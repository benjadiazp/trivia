"use client";

import { useEffect, useRef } from "react";
import { Points } from "./scoring";

// Full-screen "correct" message with the points earned and the button to
// continue. Appears after a short pause so the confetti and the green answer
// are seen first.
export default function CorrectOverlay({
  title,
  points,
  streak,
  message,
  continueLabel,
  onContinue,
}: {
  title: string;
  points: Points;
  streak: number; // correct answers in a row, including this one
  message: string; // e.g. "Llevas 3 de 15" or "¡Aseguraste una paloma!"
  continueLabel: string;
  onContinue: () => void;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  // Focus the button so the host can continue with Enter or Space.
  useEffect(() => buttonRef.current?.focus(), []);

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-5 p-8 text-center bg-green-950/80 backdrop-blur-sm animate-fade-in [animation-delay:700ms]"
      role="dialog"
      aria-labelledby="correct-title"
    >
      <h2
        id="correct-title"
        className="text-6xl md:text-8xl font-black text-white drop-shadow-[0_6px_0_rgba(20,83,45,1)] animate-pop [animation-delay:800ms]"
      >
        {title}
      </h2>
      <div className="flex flex-col items-center gap-1 animate-pop [animation-delay:1000ms]">
        <span className="text-5xl md:text-6xl font-black text-amber-300 tabular-nums">
          +{points.total}
        </span>
        <span className="text-lg md:text-xl text-green-100">
          {points.base} base
          {points.speed > 0 && ` · +${points.speed} rapidez`}
          {points.streak > 0 && ` · +${points.streak} racha`}
        </span>
      </div>
      {streak >= 3 && (
        <p className="text-3xl md:text-4xl font-black text-orange-300 animate-slam [animation-delay:1100ms]">
          🔥 ¡Racha de {streak}!
        </p>
      )}
      <p className="text-2xl md:text-3xl text-green-100 animate-fade-in [animation-delay:1200ms]">
        {message}
      </p>
      <button
        ref={buttonRef}
        className="mt-2 px-12 py-6 text-3xl font-bold bg-white text-green-700 rounded-2xl shadow-xl hover:scale-105 transition-transform focus:outline-none focus-visible:ring-8 focus-visible:ring-green-300 animate-fade-in [animation-delay:1300ms]"
        onClick={onContinue}
      >
        {continueLabel}
      </button>
    </div>
  );
}
