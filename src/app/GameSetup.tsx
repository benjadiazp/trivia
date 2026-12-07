"use client";

import { useEffect, useState } from "react";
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

const choiceClasses = (selected: boolean) =>
  `px-5 py-3 rounded-2xl text-xl font-bold border-4 transition-colors ${
    selected
      ? "bg-violet-600 border-violet-600 text-white"
      : "bg-white border-violet-200 text-violet-800 hover:border-violet-400"
  }`;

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
    <div className="min-h-screen flex flex-col items-center justify-center gap-6 p-8 pt-20 text-center">
      <h1 className="text-6xl md:text-8xl font-black text-violet-900">{title}</h1>
      <p className="text-2xl text-violet-700">{subtitle}</p>

      <div className="flex gap-3">
        <button className={choiceClasses(mode === "solo")} onClick={() => setMode("solo")}>
          👤 Individual
        </button>
        <button className={choiceClasses(mode === "teams")} onClick={() => setMode("teams")}>
          👥 Dos equipos
        </button>
      </div>
      <p className="text-lg text-violet-600 max-w-xl -mt-2">{modeDescriptions[mode]}</p>

      <div className="flex flex-wrap justify-center gap-3">
        {currentNames.map((name, i) => (
          <input
            key={`${mode}-${i}`}
            value={name}
            onChange={(e) => setName(i, e.target.value)}
            maxLength={20}
            aria-label={mode === "solo" ? "Nombre del jugador" : `Nombre del equipo ${i + 1}`}
            className="w-56 px-4 py-3 rounded-2xl border-4 border-violet-200 text-xl text-center font-semibold text-violet-900 focus:outline-none focus:border-violet-500"
          />
        ))}
      </div>

      {categories && (
        <div className="flex flex-wrap justify-center gap-2 max-w-3xl">
          <button className={choiceClasses(category === null)} onClick={() => setCategory(null)}>
            Todas
          </button>
          {categories.map((c) => (
            <button key={c} className={choiceClasses(category === c)} onClick={() => setCategory(c)}>
              {c}
            </button>
          ))}
        </div>
      )}

      <button
        className="px-12 py-6 text-3xl font-bold bg-green-500 text-white rounded-2xl shadow-lg hover:bg-green-600 hover:scale-105 transition-transform"
        onClick={start}
      >
        Comenzar
      </button>

      {records.length > 0 && (
        <div className="mt-2 w-full max-w-md">
          <h2 className="text-xl font-bold text-violet-800 mb-2">🏆 Récords</h2>
          <ol className="rounded-2xl bg-white/70 shadow divide-y divide-violet-100">
            {records.map((r, i) => (
              <li key={r.date} className="flex items-center gap-3 px-4 py-2 text-lg text-violet-900">
                <span className="w-6 font-black">{i + 1}.</span>
                <span className="flex-1 text-left font-semibold truncate">{r.name}</span>
                <span className="text-violet-500">{r.detail}</span>
                <span className="w-20 text-right font-black tabular-nums">{r.score}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
