"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import Button from "./ui/Button";
import { fadeUp, popIn, slam, springPop, stagger } from "./ui/motion";
import { GameName, GameRecord, getRecords } from "./records";
import { preloadSfx } from "./sfx";

export type GameMode = "solo" | "teams";

export type SetupResult = {
  mode: GameMode;
  names: string[]; // one name (solo) or two team names
  category: string | null; // null = all categories
};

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
    <div className="flex flex-wrap justify-center gap-2 p-1.5 rounded-3xl glass max-w-3xl">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <motion.button
            key={option.label}
            onClick={() => onChange(option.value)}
            whileTap={{ scale: 0.93 }}
            className={`relative px-5 py-2.5 rounded-2xl font-display font-bold text-xl transition-colors ${
              selected ? "text-stage-950" : "text-white/75 hover:text-white"
            }`}
            aria-pressed={selected}
          >
            {selected && (
              <motion.span
                layoutId={`choice-${id}`}
                transition={springPop}
                className="absolute inset-0 rounded-2xl bg-gold-400 shadow-glow-gold"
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
  onStart,
}: {
  game: GameName;
  title: string;
  subtitle: string;
  modeDescriptions: Record<GameMode, string>;
  categories?: string[];
  onStart: (setup: SetupResult) => void;
}) {
  const [mode, setMode] = useState<GameMode>("solo");
  const [names, setNames] = useState(DEFAULT_NAMES);
  const [category, setCategory] = useState<string | null>(null);
  const [records, setRecords] = useState<GameRecord[]>([]);

  useEffect(() => {
    setNames(loadNames());
    setRecords(getRecords(game));
    // Sound effects and music start downloading while players set up.
    preloadSfx();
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
      <motion.h1 variants={slam} className="font-display font-extrabold text-7xl md:text-8xl leading-none text-gold">
        {title}
      </motion.h1>
      <motion.p variants={fadeUp} className="text-2xl text-white/70">{subtitle}</motion.p>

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
          className="text-lg text-white/60 max-w-xl -mt-2"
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
              className="w-60 px-4 py-3 rounded-2xl glass text-2xl text-center font-display font-bold text-white placeholder-white/40 focus:bg-white/15 focus:ring-4 focus:ring-gold-400/70 focus:outline-none"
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
        <Button variant="gold" size="xl" shine onClick={start}>
          ¡Comenzar!
        </Button>
      </motion.div>

      {records.length > 0 && (
        <motion.div variants={fadeUp} className="mt-2 w-full max-w-md">
          <h2 className="font-display text-2xl font-extrabold text-gold-300 mb-2">🏆 Récords</h2>
          <motion.ol variants={stagger(0.05)} className="rounded-3xl glass overflow-hidden divide-y divide-white/10">
            {records.map((r, i) => (
              <motion.li
                key={r.date}
                variants={fadeUp}
                className={`flex items-center gap-3 px-5 py-2.5 text-lg ${i === 0 ? "bg-gold-400/15" : ""}`}
              >
                <span className="w-7 font-display font-extrabold text-gold-300">{["🥇", "🥈", "🥉"][i] ?? `${i + 1}.`}</span>
                <span className="flex-1 text-left font-semibold truncate">{r.name}</span>
                <span className="text-white/50 text-base">{r.detail}</span>
                <span className="w-20 text-right font-display font-extrabold tabular-nums">{r.score}</span>
              </motion.li>
            ))}
          </motion.ol>
        </motion.div>
      )}
    </motion.div>
  );
}
