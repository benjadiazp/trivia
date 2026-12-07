"use client";

import { useEffect, useState } from "react";
import { PhoneIcon, UsersIcon } from "@heroicons/react/24/solid";
import { playSfx } from "../sfx";

const CALL_SECONDS = 30;
const LETTERS = "ABCDEFG";

const panelClasses =
  "animate-pop w-full max-w-3xl flex flex-col items-center gap-4 px-6 py-5 rounded-3xl bg-white shadow-xl border-4";

// "Llamada": 30 seconds to ask someone in the room. The question clock is
// stopped meanwhile.
export function CallPanel({ onDone }: { onDone: () => void }) {
  const [left, setLeft] = useState(CALL_SECONDS);

  useEffect(() => {
    const timer = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (left <= 5 && left > 0) playSfx("tick");
    if (left === 0) {
      playSfx("timeUp");
      onDone();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left]);

  return (
    <div className={`${panelClasses} border-sky-300`}>
      <div className="flex items-center gap-3 text-3xl font-black text-sky-700">
        <PhoneIcon className="w-9 h-9 animate-pulse" />
        Llamada a un amigo
      </div>
      <p className="text-xl text-sky-900">
        Tienes {CALL_SECONDS} segundos para consultar a alguien de la sala.
      </p>
      <div
        className={`text-7xl font-black tabular-nums ${
          left <= 5 ? "text-red-600" : "text-sky-700"
        }`}
      >
        {left}
      </div>
      <button
        className="px-8 py-3 text-2xl font-bold bg-sky-600 text-white rounded-2xl shadow hover:bg-sky-700"
        onClick={onDone}
      >
        Terminar llamada
      </button>
    </div>
  );
}

// "Público": the host counts raised hands for each option, then a bar chart
// shows the result.
export function AudiencePanel({
  options,
  onDone,
}: {
  options: string[];
  onDone: () => void;
}) {
  const [votes, setVotes] = useState(() => options.map(() => 0));
  const [showResults, setShowResults] = useState(false);
  const total = votes.reduce((a, b) => a + b, 0);

  const change = (index: number, delta: number) =>
    setVotes((v) => v.map((n, i) => (i === index ? Math.max(0, n + delta) : n)));

  return (
    <div className={`${panelClasses} border-amber-300`}>
      <div className="flex items-center gap-3 text-3xl font-black text-amber-700">
        <UsersIcon className="w-9 h-9" />
        Pregunta al público
      </div>

      {!showResults ? (
        <>
          <p className="text-xl text-amber-900">
            Que levanten la mano para cada opción y anota cuántas hay.
          </p>
          <div className="flex flex-wrap justify-center gap-4">
            {options.map((option, i) => (
              <div key={option} className="flex flex-col items-center gap-2">
                <span className="w-12 h-12 rounded-full bg-violet-600 text-white text-2xl font-black flex items-center justify-center">
                  {LETTERS[i]}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    className="w-10 h-10 rounded-full bg-amber-100 text-2xl font-black text-amber-800 hover:bg-amber-200"
                    onClick={() => change(i, -1)}
                    aria-label={`Quitar un voto a ${LETTERS[i]}`}
                  >
                    −
                  </button>
                  <span className="w-12 text-3xl font-black tabular-nums text-violet-900">
                    {votes[i]}
                  </span>
                  <button
                    className="w-10 h-10 rounded-full bg-amber-100 text-2xl font-black text-amber-800 hover:bg-amber-200"
                    onClick={() => change(i, 1)}
                    aria-label={`Agregar un voto a ${LETTERS[i]}`}
                  >
                    +
                  </button>
                </div>
              </div>
            ))}
          </div>
          <button
            className="px-8 py-3 text-2xl font-bold bg-amber-500 text-white rounded-2xl shadow hover:bg-amber-600 disabled:opacity-40"
            disabled={total === 0}
            onClick={() => {
              playSfx("powerUp");
              setShowResults(true);
            }}
          >
            Ver resultados
          </button>
        </>
      ) : (
        <>
          <div className="flex items-end justify-center gap-6 h-48">
            {options.map((option, i) => {
              const percent = Math.round((votes[i] / total) * 100);
              return (
                <div key={option} className="flex flex-col items-center gap-2 h-full justify-end">
                  <span className="text-2xl font-black text-violet-900">{percent}%</span>
                  <div
                    className="w-16 rounded-t-xl bg-violet-500 transition-[height] duration-700 ease-out"
                    style={{ height: `${Math.max(4, percent)}%` }}
                  />
                  <span className="text-2xl font-black text-violet-700">{LETTERS[i]}</span>
                </div>
              );
            })}
          </div>
          <button
            className="px-8 py-3 text-2xl font-bold bg-amber-500 text-white rounded-2xl shadow hover:bg-amber-600"
            onClick={onDone}
          >
            Continuar
          </button>
        </>
      )}
    </div>
  );
}
