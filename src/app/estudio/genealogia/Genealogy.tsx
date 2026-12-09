"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { MagnifyingGlassIcon, MinusIcon, PlusIcon, XMarkIcon, ArrowsRightLeftIcon } from "@heroicons/react/24/solid";
import peopleData from "@/data/people.json";
import reignsData from "@/data/reigns.json";
import { springPop, springSoft } from "../../ui/motion";
import { ancestorLine, birthText, deathText, formatYear, lifespan, reignText, relate, resolvePeople, rowOrder, searchPeople, withReigns } from "./genealogy.mjs";
import type { Person, PersonData, Reign } from "./genealogy.mjs";
import { caption } from "./familyText.mjs";
import FamilyView from "./FamilyView";
import TreeView from "./TreeView";
import { eventsOf } from "../mapa/atlas.mjs";

// Two views of the same people: "Familia", one person with their parents,
// spouses and children around them (the default: it reads clearly and
// scales to every Bible character), and "Línea del tiempo", each person a
// bar from birth to death, with a line from the parents at the year each
// child was born.

const ROW = 36; // px per person
const LANE = 17; // px per row of moment labels
const YEARS_ROW = 26; // px for the years
const PAD_YEARS = 60; // empty years on each side
const MIN_ZOOM_FACTOR = 1; // the whole span fits the screen
const MAX_PX_PER_YEAR = 14;
const OPEN_END = 90; // px a bar fades out when the death year isn't known

// Jumps to a time: the chart zooms so the era fills the screen.
const ERAS = [
  { label: "Antes del Diluvio", from: -4060, to: -2330 },
  { label: "Patriarcas", from: -2400, to: -1640 },
  { label: "Egipto y el Éxodo", from: -1780, to: -1440 },
  { label: "Jueces y reyes", from: -1480, to: -580 },
  { label: "Exilio y regreso", from: -640, to: -400 },
  { label: "Jesús y los apóstoles", from: -70, to: 125 },
];

// Moments to mark on the timeline (Toda Escritura, Estudio 3).
const EVENTS = [
  { year: -2370, label: "El Diluvio" },
  { year: -1943, label: "Pacto con Abrahán" },
  { year: -1728, label: "Jacob entra en Egipto" },
  // Kings to the apostles (TNM apéndice A6; Toda Escritura, Estudio 3).
  // "Muerte de Jesús" is left out: it falls on the same year as Pentecostés.
  ...reignsData.events.filter((e) => e.label !== "Muerte de Jesús").map((e) => ({ year: e.year, label: e.label })),
];

const people = resolvePeople(withReigns(peopleData as PersonData[], reignsData.reigns as Reign[]));
const everyone = [...people.values()];
// Names that several people share: only those need their note on the timeline.
const nameCount = new Map<string, number>();
for (const p of everyone) nameCount.set(p.name, (nameCount.get(p.name) ?? 0) + 1);
// The timeline only has rows for people with years: most people in the
// Bible have none, and they are in the family view.
// Where a row starts and ends: the life when the Bible dates it, else the reign.
const startOf = (p: Person) => p.birthYear ?? p.reign?.from ?? null;
const endOf = (p: Person) => p.deathYear ?? p.reign?.to ?? startOf(p)! + 70;
const order = rowOrder(people).filter((id) => startOf(people.get(id)!) !== null);
const rowOf = new Map(order.map((id, i) => [id, i]));
const all = order.map((id) => people.get(id)!);
const captions = new Map(order.map((id, i) => [id, caption(people.get(id)!, people, order[i - 1])]));
const years = all.flatMap((p) => [p.birthYear, p.deathYear, p.reign?.from ?? null, p.reign?.to ?? null]).filter((y): y is number => y !== null);
const FIRST = Math.min(...years) - PAD_YEARS;
// To the end of the apostles' time at least (Juan wrote Apocalipsis about 96 E.C.).
const LAST = Math.max(Math.max(...years) + PAD_YEARS, 130);
const SPAN = LAST - FIRST;

// Lifetimes that overlap with this person's, only when the Bible sets both
// lives (approximate years only place the bars).
const known = (p: Person) => p.birthExact && p.deathExact && p.birthYear !== null && p.deathYear !== null;
const contemporaries = (p: Person) =>
  !known(p) ? [] : all.filter((q) => q.id !== p.id && known(q) && q.birthYear! <= p.deathYear! && q.deathYear! >= p.birthYear!);

export default function Genealogy() {
  const scroller = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1000);
  const [zoom, setZoom] = useState(1); // 1 = the whole span fits
  const [selected, setSelected] = useState<string | null>(null);
  const [compare, setCompare] = useState<{ a: string; b: string } | null>(null);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"familia" | "arbol" | "tiempo">("familia");

  // The family view's person, and the people visited before (for "Volver").
  const [center, setCenter] = useState("abrahan");
  const [history, setHistory] = useState<string[]>([]);
  const open = (id: string) => {
    if (id === center) return;
    setHistory((h) => [...h.slice(-30), center]);
    setCenter(id);
    setSelected(id);
  };
  const back = () => {
    const previous = history[history.length - 1];
    if (!previous) return;
    setHistory((h) => h.slice(0, -1));
    setCenter(previous);
    setSelected(previous);
  };

  // Fit the whole span to the screen width, and keep it fitted on resize.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    setWidth(el.clientWidth);
    return () => observer.disconnect();
  }, []);

  const pxPerYear = Math.min(MAX_PX_PER_YEAR, (width / SPAN) * zoom);
  const x = (year: number) => (year - FIRST) * pxPerYear;
  const chartWidth = SPAN * pxPerYear;
  // An era shows only the people who lived in it, one under the other.
  const [era, setEra] = useState<(typeof ERAS)[number] | null>(null);
  const rows = useMemo(
    () => (era ? all.filter((p) => startOf(p)! <= era.to && endOf(p) >= era.from) : all),
    [era]
  );
  const rowIndex = useMemo(() => new Map(rows.map((p, i) => [p.id, i])), [rows]);
  const chartHeight = rows.length * ROW + 16;

  // Where to scroll once the new zoom has been drawn: a year at a given
  // distance from the left edge, and optionally a row near the top. (Scrolling
  // right after setZoom would use the old, narrower chart.)
  const pending = useRef<{ year: number; offset: number; top?: number; smooth?: boolean } | null>(null);
  useLayoutEffect(() => {
    const el = scroller.current;
    const target = pending.current;
    if (!el || !target || view !== "tiempo") return;
    pending.current = null;
    el.scrollTo({
      left: Math.max(0, (target.year - FIRST) * pxPerYear - target.offset),
      top: target.top ?? el.scrollTop,
      behavior: target.smooth ? "smooth" : "auto",
    });
  });

  // Zoom around a point of the chart (the pointer, or the middle).
  const zoomTo = (next: number, anchorClientX?: number) => {
    const el = scroller.current;
    const clamped = Math.max(MIN_ZOOM_FACTOR, Math.min(next, (MAX_PX_PER_YEAR * SPAN) / width));
    if (!el) return setZoom(clamped);
    const rect = el.getBoundingClientRect();
    const offset = (anchorClientX ?? rect.left + rect.width / 2) - rect.left;
    pending.current = { year: (el.scrollLeft + offset) / pxPerYear + FIRST, offset };
    setZoom(clamped);
  };

  // An era fills the screen, scrolled to the first person living in it.
  const showEra = (chosen: (typeof ERAS)[number]) => {
    const era = chosen;
    const el = scroller.current;
    if (!el || width < 10) return;
    const fit = width / SPAN;
    const px = Math.min(MAX_PX_PER_YEAR, width / (era.to - era.from));
    pending.current = { year: era.from, offset: 0, top: 0 };
    setSelected(null);
    setEra(era);
    setZoom(px / fit);
  };

  // Ctrl + wheel (and trackpad pinch) zooms; two fingers pinch on touch.
  const zoomRef = useRef(zoomTo);
  useLayoutEffect(() => {
    zoomRef.current = zoomTo;
  });
  const zoomValue = useRef(zoom);
  useLayoutEffect(() => {
    zoomValue.current = zoom;
  }, [zoom]);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      zoomRef.current(zoomValue.current * Math.exp(-e.deltaY / 200), e.clientX);
    };
    const touches = new Map<number, number>();
    let startDistance = 0;
    let startZoom = 1;
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      touches.set(e.pointerId, e.clientX);
      if (touches.size === 2) {
        const [a, b] = [...touches.values()];
        startDistance = Math.abs(a - b) || 1;
        startZoom = zoomValue.current;
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!touches.has(e.pointerId)) return;
      touches.set(e.pointerId, e.clientX);
      if (touches.size === 2) {
        const [a, b] = [...touches.values()];
        zoomRef.current(startZoom * (Math.abs(a - b) / startDistance), (a + b) / 2);
      }
    };
    const onPointerUp = (e: PointerEvent) => touches.delete(e.pointerId);
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("pointerdown", onPointerDown);
    el.addEventListener("pointermove", onPointerMove);
    el.addEventListener("pointerup", onPointerUp);
    el.addEventListener("pointercancel", onPointerUp);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("pointerdown", onPointerDown);
      el.removeEventListener("pointermove", onPointerMove);
      el.removeEventListener("pointerup", onPointerUp);
      el.removeEventListener("pointercancel", onPointerUp);
    };
  }, []);

  // Bring a person into view (search, family links): zoom so their life
  // takes about half the screen, on the left (the details panel is on the
  // right), near the top.
  const focus = (id: string) => {
    setSelected(id);
    const p = people.get(id)!;
    const el = scroller.current;
    // Not measured yet (the timeline was hidden): try again shortly.
    if (el && el.clientWidth > 0 && width < 10) return void setTimeout(() => focusRef.current(id), 60);
    const start = startOf(p);
    if (!el || start === null || width < 10) return;
    const years = Math.max(lifespan(p) ?? 0, 150);
    const fit = width / SPAN;
    const nextPx = Math.min(MAX_PX_PER_YEAR, Math.max(pxPerYear, (width * 0.45) / years));
    // A person outside the chosen era brings back everyone.
    const inEra = !era || (startOf(p)! <= era.to && endOf(p) >= era.from);
    if (!inEra) setEra(null);
    const row = (inEra ? rowIndex.get(id) : rowOf.get(id)) ?? 0;
    pending.current = {
      year: start,
      offset: el.clientWidth * 0.08,
      top: Math.max(0, row * ROW - el.clientHeight * 0.25),
      smooth: true,
    };
    setZoom(nextPx / fit);
  };

  // ?persona=<id> (from the map): open on that person.
  const focusRef = useRef(focus);
  useLayoutEffect(() => {
    focusRef.current = focus;
  });
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("persona");
    if (!id || !people.has(id)) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the address after mounting
    setCenter(id);
    setSelected(id);
  }, []);

  // The tree shows the whole family of the person in view, from their
  // oldest ancestor down (Adán for most).
  const treeLine = ancestorLine(people, center);
  const treeRoot = treeLine.length ? treeLine[treeLine.length - 1].id : center;
  const showTree = () => setView("arbol");

  // Switching to the timeline brings the family view's person into sight.
  const showTimeline = () => {
    setView("tiempo");
    // Someone without dates isn't on the timeline: a note says so instead.
    if (startOf(people.get(center)!) === null) return setSelected(null);
    setTimeout(() => focusRef.current(center), 60);
  };

  const relation = useMemo(() => (compare ? relate(people, compare.a, compare.b) : null), [compare]);
  const onPath = new Set(relation?.path ?? []);
  const selectedPerson = selected ? people.get(selected)! : null;
  const together = useMemo(() => (selectedPerson ? contemporaries(selectedPerson) : []), [selectedPerson]);
  const togetherIds = new Set(together.map((p) => p.id));

  // Moment labels in at most two lanes, so the header stays short. A moment
  // with no room shows only its mark (its name on hover) until zoomed in.
  const LANES = 2;
  const laneEnds: number[] = [];
  const placed = EVENTS.map((e) => {
    const width = e.label.length * 7.6 + 14;
    const nearEnd = x(e.year) > chartWidth - width;
    const left = nearEnd ? x(e.year) - width : x(e.year);
    let lane = laneEnds.findIndex((end) => end < left);
    if (lane === -1 && laneEnds.length < LANES) lane = laneEnds.push(0) - 1;
    if (lane !== -1) laneEnds[lane] = left + width;
    return { ...e, lane, nearEnd };
  });
  const AXIS = YEARS_ROW + Math.max(1, laneEnds.length) * LANE + 4;

  // The selected person's close family, lit up on the timeline.
  const family = new Set<string>(
    selectedPerson
      ? [selectedPerson.id, selectedPerson.father, selectedPerson.mother, ...selectedPerson.allSpouses, ...selectedPerson.children].filter(
          (id): id is string => !!id
        )
      : []
  );

  // Year marks every 100 years, or 500 when zoomed out.
  const step = pxPerYear * 100 < 60 ? 500 : pxPerYear * 50 > 120 ? 50 : 100;
  const ticks: number[] = [];
  for (let y = Math.ceil(FIRST / step) * step; y <= LAST; y += step) ticks.push(y);

  const matches = searchPeople(everyone, query);

  return (
    <div className="h-dvh w-full flex flex-col pt-16">
      <header className="flex flex-wrap items-center gap-2 md:gap-3 px-4 md:px-6 pb-3">
        <h1 className="title text-3xl md:text-4xl leading-none mr-1">Genealogía</h1>

        <div role="tablist" aria-label="Vista" className="flex p-1 rounded-2xl bg-white border-2 border-violet-200">
          {(
            [
              ["familia", "👪 Familia"],
              ["arbol", "🌳 Árbol"],
              ["tiempo", "📅 Línea del tiempo"],
            ] as const
          ).map(([id, text]) => (
            <button
              key={id}
              role="tab"
              aria-selected={view === id}
              onClick={() => (id === "tiempo" ? showTimeline() : id === "arbol" ? showTree() : setView("familia"))}
              className={`px-3 py-1.5 rounded-xl font-display font-bold ${
                view === id ? "bg-violet-500 text-white" : "text-violet-600 hover:bg-violet-50"
              }`}
            >
              {text}
            </button>
          ))}
        </div>

        <Link
          href="/estudio/mapa"
          className="px-3 py-2 rounded-2xl bg-sky-100 border-2 border-sky-200 font-display font-bold text-sky-800 hover:bg-sky-200 mr-auto"
        >
          🗺️ Mapa
        </Link>

        <div className="relative">
          <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-violet-400" aria-hidden />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar persona"
            aria-label="Buscar persona"
            className="w-52 pl-10 pr-3 py-2 rounded-2xl bg-white border-2 border-violet-200 text-lg font-semibold focus:border-violet-400 focus:outline-hidden"
          />
          {matches.length > 0 && (
            <ul className="absolute z-30 left-0 mt-1 w-[24rem] max-w-[90vw] max-h-96 overflow-y-auto rounded-2xl bg-white border-2 border-violet-100 shadow-soft">
              {matches.map((p) => (
                <li key={p.id}>
                  <button
                    className="w-full text-left px-4 py-2 hover:bg-violet-50 font-semibold"
                    onClick={() => {
                      setQuery("");
                      if (view === "arbol") open(p.id);
                      else if (view === "familia" || startOf(p) === null) {
                        open(p.id);
                        setView("familia");
                      } else focus(p.id);
                    }}
                  >
                    <PersonLabel person={p} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <button
          onClick={() => setCompare(compare ? null : { a: selected ?? "abrahan", b: selected === "jacob" ? "abrahan" : "jacob" })}
          className={`flex items-center gap-2 px-4 py-2 rounded-2xl border-2 font-display font-bold text-lg ${
            compare ? "bg-violet-500 border-violet-500 text-white" : "bg-white border-violet-200 text-violet-600 hover:bg-violet-50"
          }`}
        >
          <ArrowsRightLeftIcon className="w-5 h-5" aria-hidden />
          ¿Qué relación hay?
        </button>

        <div className={`items-center gap-1 p-1 rounded-2xl bg-white border-2 border-violet-200 ${view === "tiempo" ? "flex" : "hidden"}`}>
          <button onClick={() => zoomTo(zoom / 1.6)} title="Alejar" className="p-2 rounded-xl text-violet-600 hover:bg-violet-50">
            <MinusIcon className="w-5 h-5" />
            <span className="sr-only">Alejar</span>
          </button>
          <button
            onClick={() => {
              setEra(null);
              zoomTo(1);
            }}
            className="px-2 font-display font-bold text-violet-600 hover:bg-violet-50 rounded-xl"
          >
            Ver todo
          </button>
          <button onClick={() => zoomTo(zoom * 1.6)} title="Acercar" className="p-2 rounded-xl text-violet-600 hover:bg-violet-50">
            <PlusIcon className="w-5 h-5" />
            <span className="sr-only">Acercar</span>
          </button>
        </div>
      </header>

      <AnimatePresence>
        {compare && relation && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={springSoft}
            className="mx-4 md:mx-6 mb-3 p-4 rounded-3xl bg-amber-50 border-2 border-amber-200 flex flex-wrap items-center gap-3"
          >
            <PersonSelect value={compare.a} onChange={(a) => setCompare({ ...compare, a })} label="Persona 1" />
            <button
              onClick={() => setCompare({ a: compare.b, b: compare.a })}
              title="Intercambiar"
              className="p-2 rounded-xl text-amber-700 hover:bg-amber-100"
            >
              <ArrowsRightLeftIcon className="w-5 h-5" />
              <span className="sr-only">Intercambiar</span>
            </button>
            <PersonSelect value={compare.b} onChange={(b) => setCompare({ ...compare, b })} label="Persona 2" />
            <div className="basis-full md:basis-auto md:ml-2 font-display font-extrabold text-xl md:text-2xl text-amber-900">
              {relation.lines.map((line) => (
                <p key={line}>{line}.</p>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {view !== "tiempo" && (
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-auto lg:overflow-hidden border-t-2 border-violet-100 bg-white/60">
          {view === "familia" ? (
            <div className="lg:flex-1 lg:overflow-auto">
              <FamilyView people={people} center={people.get(center)!} history={history} onOpen={open} onBack={back} />
            </div>
          ) : (
            <div className="min-h-[70vh] lg:min-h-0 lg:flex-1 min-w-0 flex flex-col">
              <TreeView people={people} rootId={treeRoot} selectedId={center} onSelect={open} />
            </div>
          )}
          <div className="lg:w-[26rem] lg:overflow-y-auto p-3 lg:border-l-2 border-violet-100">
            <Details
              inline
              person={people.get(center)!}
              together={contemporaries(people.get(center)!)}
              onClose={() => {}}
              onFocus={open}
              onCompare={() => setCompare({ a: center, b: compare?.b && compare.b !== center ? compare.b : people.get(center)!.father ?? "adan" })}
            />
          </div>
        </div>
      )}

      {view === "tiempo" && (
        <div className="flex flex-wrap items-center gap-1.5 px-4 md:px-6 pb-2">
          {ERAS.map((e) => (
            <button
              key={e.label}
              onClick={() => showEra(e)}
              aria-pressed={era === e}
              className={`px-3 py-1 rounded-full border-2 font-display font-bold ${
                era === e ? "bg-violet-500 border-violet-500 text-white" : "bg-white border-violet-200 text-violet-700 hover:bg-violet-50"
              }`}
            >
              {e.label}
            </button>
          ))}
          {era && (
            <span className="text-ink-soft font-semibold">
              {rows.length} personas con fechas en esta época
            </span>
          )}
        </div>
      )}
      {view === "tiempo" && <Legend />}
      {view === "tiempo" && startOf(people.get(center)!) === null && (
        <p className="mx-4 md:mx-6 mb-2 px-4 py-2 rounded-2xl bg-amber-50 border-2 border-amber-200 font-semibold text-amber-900">
          La Biblia no da fechas para {people.get(center)!.name}, así que no aparece en la línea del tiempo. Aquí están las{" "}
          {all.length} personas con fechas.
        </p>
      )}

      {/* Two-finger pinch zooms the chart (handled below), so the browser
          only pans. */}
      <div
        ref={scroller}
        style={{ touchAction: "pan-x pan-y" }}
        className={`relative flex-1 overflow-auto overscroll-contain border-t-2 border-violet-100 bg-white/60 ${view === "tiempo" ? "" : "hidden"}`}
      >
        {/* The years and moments stay at the top while scrolling down. */}
        <svg width={chartWidth} height={AXIS} className="sticky top-0 z-10 block select-none bg-cream border-b border-violet-100">
          {ticks.map((y) => (
            <text key={y} x={x(y) + 4} y={AXIS - 10} className="fill-ink-soft text-[12px] font-semibold">
              {formatYear(y)}
            </text>
          ))}
          {placed.map((e) =>
            e.lane === -1 ? (
              <circle key={e.label} cx={x(e.year)} cy={AXIS - 4} r={4} className="fill-sky-500">
                <title>{`${e.label} (${formatYear(e.year)})`}</title>
              </circle>
            ) : (
              <text
                key={e.label}
                x={x(e.year) + (e.nearEnd ? -5 : 5)}
                y={14 + e.lane * LANE}
                textAnchor={e.nearEnd ? "end" : "start"}
                className="fill-sky-700 text-[13px] font-bold"
              >
                <title>{formatYear(e.year)}</title>
                {e.label}
              </text>
            )
          )}
        </svg>
        <svg width={chartWidth} height={chartHeight} className="block select-none">
          {ticks.map((y) => (
            <line key={y} x1={x(y)} x2={x(y)} y1={0} y2={chartHeight} className="stroke-violet-100" />
          ))}
          {EVENTS.map((e) => (
            <line
              key={e.label}
              x1={x(e.year)}
              x2={x(e.year)}
              y1={0}
              y2={chartHeight}
              className="stroke-sky-400"
              strokeDasharray="6 5"
              strokeWidth={2}
            />
          ))}

          {/* The selected person's lifetime, to see who lived at the same time */}
          {selectedPerson && known(selectedPerson) && (
            <rect
              x={x(selectedPerson.birthYear!)}
              y={0}
              width={x(selectedPerson.deathYear!) - x(selectedPerson.birthYear!)}
              height={chartHeight}
              className="fill-amber-200/25"
            />
          )}

          <g>
            {/* Parents → child, at the year the child was born */}
            {rows.map((child) => {
              if (child.birthYear === null) return null;
              const parents = [child.father, child.mother].filter((id): id is string => !!id && people.has(id));
              if (!parents.length) return null;
              const parentRows = parents.map((id) => rowIndex.get(id)).filter((r): r is number => r !== undefined);
              if (!parentRows.length) return null;
              const childRow = rowIndex.get(child.id)!;
              const cx = x(child.birthYear);
              const top = Math.min(...parentRows, childRow) * ROW + ROW / 2;
              const bottom = Math.max(...parentRows, childRow) * ROW + ROW / 2;
              const highlighted = onPath.has(child.id) && parents.some((id) => onPath.has(id));
              const ofSelected = !!selected && (child.id === selected || parents.includes(selected));
              return (
                <g key={`link-${child.id}`}>
                  <line
                    x1={cx}
                    x2={cx}
                    y1={top}
                    y2={bottom}
                    strokeWidth={highlighted || ofSelected ? 3 : 1.5}
                    className={highlighted ? "stroke-amber-500" : ofSelected ? "stroke-violet-600" : selected ? "stroke-violet-200" : "stroke-violet-300"}
                  />
                  {parentRows.map((r) => (
                    <circle
                      key={r}
                      cx={cx}
                      cy={r * ROW + ROW / 2}
                      r={ofSelected ? 5 : 3.5}
                      className={highlighted ? "fill-amber-500" : ofSelected ? "fill-violet-600" : "fill-violet-400"}
                    />
                  ))}
                </g>
              );
            })}

            {rows.map((p, i) => (
              <PersonBar
                key={p.id}
                person={p}
                y={i * ROW}
                x={x}
                selected={p.id === selected}
                onPath={onPath.has(p.id)}
                together={togetherIds.has(p.id)}
                dimmed={!!selected && !family.has(p.id) && !onPath.has(p.id)}
                caption={captions.get(p.id) ?? ""}
                chartWidth={chartWidth}
                onSelect={() => setSelected(p.id === selected ? null : p.id)}
              />
            ))}
          </g>
        </svg>
      </div>

      <AnimatePresence>
        {view === "tiempo" && selectedPerson && (
          <Details
            key={selectedPerson.id}
            person={selectedPerson}
            together={together}
            onClose={() => setSelected(null)}
            onFocus={focus}
            onCompare={() => setCompare({ a: selectedPerson.id, b: compare?.b && compare.b !== selectedPerson.id ? compare.b : selectedPerson.father ?? "adan" })}
            onFamily={() => {
              open(selectedPerson.id);
              setView("familia");
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

function PersonBar({
  person: p,
  y,
  x,
  selected,
  onPath,
  together,
  dimmed,
  caption,
  chartWidth,
  onSelect,
}: {
  person: Person;
  y: number;
  x: (year: number) => number;
  selected: boolean;
  onPath: boolean;
  together: boolean;
  dimmed: boolean;
  caption: string;
  chartWidth: number;
  onSelect: () => void;
}) {
  const from = startOf(p);
  if (from === null) return null;
  const start = x(from);
  // A king whose birth year isn't known is drawn as his reign.
  const reignOnly = p.birthYear === null && !!p.reign;
  const end = p.deathYear !== null ? x(p.deathYear) : reignOnly ? x(p.reign!.to) : Math.max(start + OPEN_END, p.reign ? x(p.reign.to) : 0);
  const colors =
    p.sex === "f"
      ? { fill: "#fbcfe8", edge: "#ec4899" }
      : { fill: "#bae6fd", edge: "#0284c7" };
  const gradient = `fade-${p.id}`;
  // The name in bold and one short grey line: what tells them apart when the
  // name is shared, else who their parents are.
  const label = p.name;
  const shared = !!p.note && (nameCount.get(p.name) ?? 0) > 1;
  const grey = shared ? p.note! : caption;
  // The label starts inside the bar. Near the right edge the grey line goes
  // first, and only a name that still doesn't fit moves left of the bar.
  const nameWidth = label.length * 9 + 16;
  const greyWidth = grey.length * 6.6 + 8;
  const room = chartWidth - start;
  const flip = nameWidth > room && start - nameWidth > 0;
  const showGrey = !!grey && (flip ? start - nameWidth - greyWidth > 0 : nameWidth + greyWidth <= room);
  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={shared ? `${label} (${p.note})` : label}
      onClick={onSelect}
      onKeyDown={(e) => (e.key === "Enter" ? onSelect() : undefined)}
      className="cursor-pointer outline-none"
      opacity={dimmed ? 0.35 : 1}
    >
      {p.deathYear === null && !reignOnly && (
        <defs>
          <linearGradient id={gradient}>
            <stop offset="0" stopColor={colors.fill} />
            <stop offset="1" stopColor={colors.fill} stopOpacity="0" />
          </linearGradient>
        </defs>
      )}
      <rect
        x={start}
        y={y + 4}
        width={Math.max(6, end - start)}
        height={ROW - 10}
        rx={8}
        fill={p.deathYear === null && !reignOnly ? `url(#${gradient})` : colors.fill}
        stroke={selected ? "#7c3aed" : onPath ? "#f59e0b" : colors.edge}
        strokeWidth={selected || onPath ? 3 : 1.5}
        strokeDasharray={p.birthExact || reignOnly ? undefined : "5 4"}
        opacity={together || selected || onPath ? 1 : 0.92}
      />
      {/* The years they reigned, as a gold band along the bottom of the bar. */}
      {p.reign && (
        <rect
          x={x(p.reign.from)}
          y={y + ROW - 12}
          width={Math.max(3, x(p.reign.to) - x(p.reign.from))}
          height={5}
          rx={2}
          className="fill-amber-500 pointer-events-none"
        />
      )}
      <text
        x={flip ? start - 8 : start + 8}
        textAnchor={flip ? "end" : "start"}
        y={y + ROW / 2 + 5}
        // A light outline behind the letters keeps names readable over the lines.
        style={{ paintOrder: "stroke", stroke: "#fffaf3", strokeWidth: 4, strokeLinejoin: "round" }}
        className="fill-ink text-[15px] font-bold pointer-events-none"
      >
        {label}
        {showGrey && <tspan className="fill-ink-soft text-[12px] font-semibold">{`  ${grey}`}</tspan>}
      </text>
    </g>
  );
}

// A name, its other names, and what tells it apart from others with the same
// name ("Zacarías · rey de Israel").
function PersonLabel({ person: p }: { person: Person }) {
  return (
    <span className="flex flex-col leading-tight">
      <span>{p.names.join(" / ")}</span>
      {p.note && <span className="text-sm text-ink-soft font-normal">{p.note}</span>}
    </span>
  );
}

// Choosing a person among thousands: type part of the name.
function PersonSelect({ value, onChange, label }: { value: string; onChange: (id: string) => void; label: string }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const current = people.get(value)!;
  const found = searchPeople(everyone, query, 30);
  return (
    <div className="relative">
      <input
        value={open ? query : current.name}
        onFocus={() => {
          setOpen(true);
          setQuery("");
        }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => setQuery(e.target.value)}
        aria-label={label}
        placeholder="Escribe un nombre"
        className="w-48 px-3 py-2 rounded-2xl bg-white border-2 border-amber-200 font-display font-bold text-lg text-ink focus:border-amber-400 focus:outline-hidden"
      />
      {open && found.length > 0 && (
        <ul className="absolute z-30 mt-1 w-[22rem] max-w-[85vw] max-h-80 overflow-y-auto rounded-2xl bg-white border-2 border-amber-100 shadow-soft">
          {found.map((p) => (
            <li key={p.id}>
              <button
                className="w-full text-left px-4 py-2 hover:bg-amber-50 font-semibold"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange(p.id);
                  setOpen(false);
                }}
              >
                <PersonLabel person={p} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Details({
  person: p,
  together,
  inline,
  onClose,
  onFocus,
  onCompare,
  onFamily,
}: {
  person: Person;
  together: Person[];
  inline?: boolean;
  onClose: () => void;
  onFocus: (id: string) => void;
  onCompare: () => void;
  onFamily?: () => void;
}) {
  useEffect(() => {
    if (inline) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, inline]);

  const death = deathText(p);
  const chips = (label: string, ids: string[]) =>
    ids.length > 0 && (
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-ink-soft font-semibold">{label}:</span>
        {ids.map((id) => (
          <button
            key={id}
            onClick={() => onFocus(id)}
            className="px-3 py-1 rounded-full bg-violet-50 border border-violet-100 font-bold text-violet-700 hover:bg-violet-100"
          >
            {people.get(id)!.name}
          </button>
        ))}
      </div>
    );

  return (
    <motion.aside
      initial={{ opacity: 0, y: inline ? 0 : 40 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 40 }}
      transition={springPop}
      className={
        inline
          ? "card p-5 flex flex-col gap-3"
          : "fixed z-40 inset-x-3 bottom-3 md:inset-x-auto md:right-4 md:bottom-4 md:w-[26rem] max-h-[60dvh] overflow-y-auto card p-5 flex flex-col gap-3"
      }
      role={inline ? undefined : "dialog"}
      aria-label={p.name}
    >
      <div className="flex items-start gap-3">
        <div className="flex-1">
          <h2 className="font-display font-extrabold text-3xl text-ink leading-tight">{p.names.join(" / ")}</h2>
          {p.note && <p className="text-ink-soft font-semibold">({p.note})</p>}
        </div>
        {!inline && (
          <button onClick={onClose} className="p-2 rounded-full text-violet-500 hover:bg-violet-50" title="Cerrar">
            <XMarkIcon className="w-6 h-6" />
            <span className="sr-only">Cerrar</span>
          </button>
        )}
      </div>

      {p.birthYear === null ? (
        <p className="rounded-2xl bg-violet-50 px-4 py-3 font-semibold text-ink-soft">{birthText(p)}</p>
      ) : (
      <div className="rounded-2xl bg-violet-50 px-4 py-3 font-semibold text-ink">
        {p.birthExact ? (
          <p>Nació en {birthText(p)}</p>
        ) : (
          <p>
            <span className="text-ink-soft">Fecha aproximada. </span>
            <span className="font-normal">{birthText(p)}</span>
          </p>
        )}
        {death ? <p>{death}</p> : <p className="text-ink-soft">La Biblia no dice cuándo murió.</p>}
      </div>
      )}

      {p.reign && (
        <p className="rounded-2xl bg-amber-50 px-4 py-2 font-semibold text-amber-900">
          👑 {reignText(p.reign, p.sex)}
          {p.reign.note && <span className="block text-sm font-normal text-amber-800">{p.reign.note}</span>}
          <span className="block text-xs font-normal text-amber-700">Fuente: {p.reign.source}</span>
        </p>
      )}
      {p.about && <p className="text-lg text-ink">{p.about}</p>}

      {onFamily && (
        <button
          onClick={onFamily}
          className="self-start px-4 py-2 rounded-2xl bg-violet-500 text-white font-display font-bold hover:bg-violet-600"
        >
          👪 Ver su familia
        </button>
      )}
      {!inline && chips("Padre", p.father ? [p.father] : [])}
      {!inline && chips("Madre", p.mother ? [p.mother] : [])}
      {!inline && chips(p.sex === "f" ? "Esposo" : p.allSpouses.length > 1 ? "Esposas" : "Esposa", p.allSpouses)}
      {!inline && chips("Hijos", p.children)}

      {together.length > 0 && (
        <p className="text-ink-soft">
          <span className="font-semibold">Vivió al mismo tiempo que: </span>
          {together.map((q) => q.name).join(", ")}.
        </p>
      )}

      <p className="text-sm text-ink-soft">
        <span className="font-semibold">Textos: </span>
        {p.refs?.join("; ")}
        {p.it && (
          <>
            <br />
            <span className="font-semibold">Quién es: </span>
            {p.itId ? (
              // Perspicacia on wol.jw.org (needs internet).
              <a
                href={`https://wol.jw.org/es/wol/d/r4/lp-s/${p.itId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-violet-300 hover:text-violet-700"
              >
                Perspicacia, «{p.it}»
              </a>
            ) : (
              <>Perspicacia, «{p.it}»</>
            )}
          </>
        )}
      </p>

      <div className="flex flex-wrap gap-2">
        {eventsOf(p.id).length > 0 && (
          <Link
            href={`/estudio/mapa?persona=${p.id}`}
            className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-sky-100 border-2 border-sky-200 font-display font-bold text-sky-800 hover:bg-sky-200"
          >
            🗺️ Ver en el mapa ({eventsOf(p.id).length})
          </Link>
        )}
        <button
          onClick={onCompare}
          className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-amber-100 border-2 border-amber-200 font-display font-bold text-amber-800 hover:bg-amber-200"
        >
          <ArrowsRightLeftIcon className="w-5 h-5" aria-hidden />
          ¿Qué relación tiene con…?
        </button>
      </div>
    </motion.aside>
  );
}

// What the bars mean.
function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 md:px-6 pb-2 text-sm font-semibold text-ink-soft">
      <span className="flex items-center gap-1.5">
        <span className="w-8 h-3.5 rounded-md bg-sky-200 border-2 border-sky-600" /> Hombre
      </span>
      <span className="flex items-center gap-1.5">
        <span className="w-8 h-3.5 rounded-md bg-pink-200 border-2 border-pink-500" /> Mujer
      </span>
      <span className="flex items-center gap-1.5">
        <span className="w-8 h-3.5 rounded-md border-2 border-dashed border-ink-soft" /> Aproximadas
      </span>
      <span className="flex items-center gap-1.5">
        <span className="w-8 h-3.5 rounded-md bg-gradient-to-r from-sky-200 to-transparent border-2 border-r-0 border-sky-600" /> Muerte desconocida
      </span>
      <span className="flex items-center gap-1.5">
        <span className="w-8 h-1.5 rounded bg-amber-500" /> Reinado
      </span>
      <span className="flex items-center gap-1.5">
        <span className="w-0.5 h-4 bg-violet-400" />
        <span className="w-2 h-2 rounded-full bg-violet-500" /> Padres → hijo (año en que nació)
      </span>
    </div>
  );
}
