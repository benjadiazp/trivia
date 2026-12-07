"use client";

import { useEffect, useRef } from "react";

// Shown on top of the question after a wrong answer or a time-out. It waits a
// moment before appearing, so everyone first sees which answer was correct.
// - dramatic (individual game over): dark red, the title slams in.
// - otherwise (teams, the game goes on): a calmer card.
export default function LostOverlay({
  title,
  correctAnswer,
  message,
  dramatic,
  actions,
}: {
  title: string;
  correctAnswer: string;
  message?: string;
  dramatic: boolean;
  actions: { label: string; onClick: () => void }[];
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => buttonRef.current?.focus(), []);

  return (
    <div
      className={`fixed inset-0 z-40 flex flex-col items-center justify-center gap-6 p-8 text-center backdrop-blur-sm animate-fade-in [animation-delay:1200ms] ${
        dramatic ? "bg-red-950/90" : "bg-slate-900/85"
      }`}
      role="alertdialog"
      aria-labelledby="lost-title"
    >
      <h2
        id="lost-title"
        className={`font-black text-white [animation-delay:1400ms] ${
          dramatic
            ? "text-7xl md:text-9xl drop-shadow-[0_6px_0_rgba(127,29,29,1)] animate-slam"
            : "text-6xl md:text-8xl animate-pop"
        }`}
      >
        {title}
      </h2>
      <p className="text-2xl md:text-4xl text-red-100 animate-fade-in [animation-delay:2000ms]">
        La respuesta correcta era <strong className="text-white">{correctAnswer}</strong>
      </p>
      {message && (
        <p className="text-2xl md:text-3xl font-bold text-amber-300 animate-fade-in [animation-delay:2200ms]">
          {message}
        </p>
      )}
      <div className="mt-4 flex flex-wrap justify-center gap-4 animate-fade-in [animation-delay:2400ms]">
        {actions.map((action, i) => (
          <button
            key={action.label}
            ref={i === 0 ? buttonRef : undefined}
            className={`px-10 py-5 text-2xl md:text-3xl font-bold rounded-2xl shadow-xl hover:scale-105 transition-transform focus:outline-none focus-visible:ring-8 focus-visible:ring-white/50 ${
              i === 0 ? "bg-white text-red-700" : "bg-white/15 text-white"
            }`}
            onClick={action.onClick}
          >
            {action.label}
          </button>
        ))}
      </div>
    </div>
  );
}
