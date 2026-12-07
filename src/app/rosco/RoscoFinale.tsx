"use client";

import { useEffect, useRef, useState } from "react";
import { Word } from "@/types";
import { celebrateCorrect, celebratePrize } from "../celebrate";
import { playSfx } from "../sfx";
import { NewRecordBadge } from "../trivia/EndActions";

export const rating = (guessed: number, total: number) => {
  const ratio = guessed / total;
  if (ratio === 1) return "¡Perfecto!";
  if (ratio >= 0.8) return "¡Excelente!";
  if (ratio >= 0.6) return "¡Muy bien!";
  if (ratio >= 0.4) return "¡Buen intento!";
  return "¡A seguir practicando!";
};

const COUNT_DURATION_MS = 1500;

const chipClasses = (state: Word["state"]) =>
  state === "guessed"
    ? "bg-green-500 border-green-300 text-white"
    : state === "failed"
    ? "bg-red-500 border-red-300 text-white"
    : "bg-white/20 border-white/40 text-white";

// Full-screen end of the rosco: the score counts up, then the rating and
// confetti appear, followed by the words that were missed.
export default function RoscoFinale({
  words,
  timedOut,
  secondsLeft,
  playerName,
  recordPosition,
  actions,
}: {
  words: Word[];
  timedOut: boolean;
  secondsLeft: number;
  playerName?: string; // shown in team games
  recordPosition: number; // -1 if not a record
  actions: { label: string; onClick: () => void }[];
}) {
  const guessed = words.filter((w) => w.state === "guessed").length;
  const failed = words.filter((w) => w.state === "failed").length;
  const unanswered = words.length - guessed - failed;
  const missed = words.filter((w) => w.state !== "guessed");

  const [shown, setShown] = useState(0);
  const [countDone, setCountDone] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (timedOut) playSfx("timeUp");
  }, [timedOut]);

  // A blip for each point while the score counts up.
  useEffect(() => {
    if (shown > 0) playSfx("blip");
  }, [shown]);

  // Count the score up from 0, starting once the title has landed.
  useEffect(() => {
    let frame = 0;
    const delay = setTimeout(() => {
      const start = performance.now();
      const tick = (now: number) => {
        const progress = Math.min(1, (now - start) / COUNT_DURATION_MS);
        setShown(Math.round(guessed * progress));
        if (progress < 1) {
          frame = requestAnimationFrame(tick);
        } else {
          setCountDone(true);
        }
      };
      frame = requestAnimationFrame(tick);
    }, 700);
    return () => {
      clearTimeout(delay);
      cancelAnimationFrame(frame);
    };
  }, [guessed]);

  useEffect(() => {
    if (!countDone) return;
    if (guessed === words.length) {
      celebratePrize();
      playSfx("fanfare");
    } else if (guessed / words.length >= 0.6) {
      celebrateCorrect();
      playSfx("fanfare");
    } else {
      playSfx("correct");
    }
    buttonRef.current?.focus();
  }, [countDone, guessed, words.length]);

  return (
    <div
      className="fixed inset-0 z-40 overflow-y-auto bg-violet-950/95 backdrop-blur-sm animate-fade-in"
      role="dialog"
      aria-labelledby="finale-title"
    >
      <div className="min-h-full flex flex-col items-center justify-center gap-4 p-6 pt-20 text-center text-white">
        {playerName && (
          <p className="px-5 py-2 rounded-full bg-white/15 text-2xl font-bold">{playerName}</p>
        )}
        <h2
          id="finale-title"
          className="text-5xl md:text-7xl font-black drop-shadow-[0_5px_0_rgba(46,16,101,1)] animate-slam"
        >
          {timedOut ? "¡Se acabó el tiempo!" : "¡Rosco completado!"}
        </h2>

        <div className="flex items-baseline gap-3">
          <span
            className={`text-8xl md:text-9xl font-black tabular-nums ${
              countDone ? "text-green-400 animate-pop" : "text-white"
            }`}
          >
            {shown}
          </span>
          <span className="text-3xl md:text-4xl text-violet-200">
            de {words.length}
          </span>
        </div>

        <p
          className={`text-4xl md:text-5xl font-black text-amber-300 ${
            countDone ? "animate-pop" : "invisible"
          }`}
        >
          {rating(guessed, words.length)}
        </p>

        <div
          className={`flex flex-wrap justify-center gap-x-8 gap-y-2 text-xl md:text-2xl text-violet-100 ${
            countDone ? "animate-fade-in" : "invisible"
          }`}
        >
          <span>✅ {guessed} {guessed === 1 ? "acierto" : "aciertos"}</span>
          <span>❌ {failed} {failed === 1 ? "fallo" : "fallos"}</span>
          {unanswered > 0 && <span>⏭️ {unanswered} sin responder</span>}
          {!timedOut && <span>⏱️ {Math.ceil(secondsLeft)} s de sobra</span>}
        </div>

        {/* Every letter, colored by result */}
        <div
          className={`flex flex-wrap justify-center gap-1.5 max-w-3xl ${
            countDone ? "animate-fade-in [animation-delay:300ms]" : "invisible"
          }`}
        >
          {words.map((word) => (
            <span
              key={word.letter}
              className={`w-9 h-9 rounded-full border-2 flex items-center justify-center font-bold ${chipClasses(
                word.state
              )}`}
            >
              {word.letter}
            </span>
          ))}
        </div>

        {missed.length > 0 && (
          <div
            className={`max-w-4xl ${
              countDone ? "animate-fade-in [animation-delay:600ms]" : "invisible"
            }`}
          >
            <p className="text-lg text-violet-300 mb-2">Las palabras que faltaron:</p>
            <div className="flex flex-wrap justify-center gap-2">
              {missed.map((word) => (
                <span
                  key={word.letter}
                  className="px-3 py-1 rounded-full bg-white/10 text-lg"
                >
                  <strong className="text-violet-300">{word.letter}</strong>{" "}
                  {word.word}
                </span>
              ))}
            </div>
          </div>
        )}

        {countDone && <NewRecordBadge position={recordPosition} />}

        <div
          className={`mt-2 flex flex-wrap justify-center gap-4 ${
            countDone ? "animate-fade-in [animation-delay:900ms]" : "invisible"
          }`}
        >
          {actions.map((action, i) => (
            <button
              key={action.label}
              ref={i === 0 ? buttonRef : undefined}
              className={`px-10 py-5 text-2xl md:text-3xl font-bold rounded-2xl shadow-xl hover:scale-105 transition-transform focus:outline-none focus-visible:ring-8 focus-visible:ring-violet-400 ${
                i === 0 ? "bg-white text-violet-800" : "bg-white/15 text-white"
              }`}
              onClick={action.onClick}
            >
              {action.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
