"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import Button from "./ui/Button";
import { fadeUp, popIn, slam, springPop, stagger } from "./ui/motion";
import { dropCheckpoint } from "./checkpointStore";
import { GameName, GameRecord, getRecords } from "./records";
import { preloadSfx } from "./sfx";

export type GameMode = "solo" | "teams";

export type SetupResult = {
  mode: GameMode;
  names: string[]; // one name (solo) or two team names
  category: string | null; // null = all categories
};

// A game cut by a reload or a crash: where it was, and how to go on with it.
export type SavedGame = { place: string; resume: () => void };

const NAMES_KEY = "player-names";
const DEFAULT_NAMES = { solo: ["Jugador"], teams: ["Equipo 1", "Equipo 2"] };

const loadNames = (): typeof DEFAULT_NAMES => {
  try {
    return { ...DEFAULT_NAMES, ...JSON.parse(localStorage.getItem(NAMES_KEY) ?? "{}") };
  } catch {
    return DEFAULT_NAMES;
  }
};

// A row of choices with a gold highlight that slides to the selected one.
function Choices<T extends string | null>({
  id,
  options,
  value,
  onChange,
}: {
  id: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex flex-wrap justify-center gap-2 p-1.5 rounded-3xl bg-white border-2 border-violet-100 shadow-soft max-w-3xl">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <motion.button
            key={option.label}
            onClick={() => onChange(option.value)}
            whileTap={{ scale: 0.93 }}
            className={`relative px-5 py-2.5 rounded-2xl font-display font-bold text-xl transition-colors ${
              selected ? "text-white" : "text-violet-600 hover:bg-violet-50"
            }`}
            aria-pressed={selected}
          >
            {selected && (
              <motion.span
                layoutId={`choice-${id}`}
                transition={springPop}
                className="absolute inset-0 rounded-2xl bg-violet-500 shadow-[0_4px_0_#6d28d9]"
              />
            )}
            <span className="relative">{option.label}</span>
          </motion.button>
        );
      })}
    </div>
  );
}

// Start screen shared by both games: mode, names, optional category and the
// table of best scores.
export default function GameSetup({
  game,
  title,
  subtitle,
  modeDescriptions,
  categories,
  findSaved,
  onStart,
}: {
  game: GameName;
  title: string;
  subtitle: string;
  modeDescriptions: Record<GameMode, string>;
  categories?: string[];
  findSaved: () => SavedGame | null;
  onStart: (setup: SetupResult) => void;
}) {
  const [mode, setMode] = useState<GameMode>("solo");
  const [names, setNames] = useState(DEFAULT_NAMES);
  const [category, setCategory] = useState<string | null>(null);
  const [records, setRecords] = useState<GameRecord[]>([]);
  const [saved, setSaved] = useState<SavedGame | null>(null);

  // Saved names and records live in localStorage, read after mount so the
  // server render matches the first client render.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNames(loadNames());
    setRecords(getRecords(game));
    setSaved(findSaved());
    // Sound effects and music start downloading while players set up.
    preloadSfx();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game]);

  const currentNames = names[mode];
  const setName = (index: number, value: string) =>
    setNames((all) => ({
      ...all,
      [mode]: all[mode].map((name, i) => (i === index ? value : name)),
    }));

  const start = () => {
    const cleaned = currentNames.map(
      (name, i) => name.trim() || DEFAULT_NAMES[mode][i]
    );
    localStorage.setItem(NAMES_KEY, JSON.stringify({ ...names, [mode]: cleaned }));
    onStart({ mode, names: cleaned, category });
  };

  return (
    <motion.div
      className="min-h-screen flex flex-col items-center justify-center gap-5 p-8 pt-20 text-center"
      initial="hidden"
      animate="show"
      variants={stagger(0.07)}
    >
      <motion.h1 variants={slam} className="title text-7xl md:text-8xl leading-none">
        {title}
      </motion.h1>
      <motion.p variants={fadeUp} className="text-2xl text-ink-soft font-semibold">{subtitle}</motion.p>

      <AnimatePresence>
        {saved && (
          <motion.div
            key="saved"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={springPop}
            className="card flex flex-col items-center gap-4 px-8 py-5"
          >
            <div>
              <p className="font-display text-2xl font-extrabold text-violet-600">Hay una partida sin terminar</p>
              <p className="text-lg text-ink-soft font-semibold">{saved.place}</p>
            </div>
            <div className="flex flex-wrap justify-center gap-4">
              <Button variant="primary" size="md" onClick={saved.resume}>
                Continuar partida
              </Button>
              <Button
                variant="white"
                size="md"
                onClick={() => {
                  dropCheckpoint(game);
                  setSaved(null);
                }}
              >
                Descartar
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div variants={fadeUp}>
        <Choices
          id="mode"
          value={mode}
          onChange={setMode}
          options={[
            { value: "solo", label: "👤 Individual" },
            { value: "teams", label: "👥 Dos equipos" },
          ]}
        />
      </motion.div>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.p
          key={mode}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          className="text-lg text-ink-soft max-w-xl -mt-2"
        >
          {modeDescriptions[mode]}
        </motion.p>
      </AnimatePresence>

      <motion.div variants={fadeUp} className="flex flex-wrap justify-center gap-3" layout>
        <AnimatePresence initial={false} mode="popLayout">
          {currentNames.map((name, i) => (
            <motion.input
              key={`${mode}-${i}`}
              layout
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              transition={springPop}
              value={name}
              onChange={(e) => setName(i, e.target.value)}
              maxLength={20}
              aria-label={mode === "solo" ? "Nombre del jugador" : `Nombre del equipo ${i + 1}`}
              className="w-60 px-4 py-3 rounded-2xl bg-white border-2 border-violet-200 shadow-soft text-2xl text-center font-display font-bold text-ink focus:border-violet-400 focus:ring-4 focus:ring-violet-200 focus:outline-hidden"
            />
          ))}
        </AnimatePresence>
      </motion.div>

      {categories && (
        <motion.div variants={fadeUp}>
          <Choices
            id="category"
            value={category}
            onChange={setCategory}
            options={[
              { value: null, label: "Todas" },
              ...categories.map((c) => ({ value: c, label: c })),
            ]}
          />
        </motion.div>
      )}

      <motion.div variants={popIn}>
        <Button variant="green" size="xl" onClick={start}>
          ¡Comenzar!
        </Button>
      </motion.div>

      {records.length > 0 && (
        <motion.div variants={fadeUp} className="mt-2 w-full max-w-md">
          <h2 className="font-display text-2xl font-extrabold text-violet-600 mb-2">🏆 Récords</h2>
          <motion.ol variants={stagger(0.05)} className="card overflow-hidden divide-y-2 divide-violet-50">
            {records.map((r, i) => (
              <motion.li
                key={r.date}
                variants={fadeUp}
                className={`flex items-center gap-3 px-5 py-2.5 text-lg ${i === 0 ? "bg-amber-50" : ""}`}
              >
                <span className="w-7 font-display font-extrabold text-violet-400">{["🥇", "🥈", "🥉"][i] ?? `${i + 1}.`}</span>
                <span className="flex-1 text-left font-semibold truncate">{r.name}</span>
                <span className="text-ink-soft text-base">{r.detail}</span>
                <span className="w-20 text-right font-display font-extrabold tabular-nums text-violet-600">{r.score}</span>
              </motion.li>
            ))}
          </motion.ol>
        </motion.div>
      )}
    </motion.div>
  );
}
