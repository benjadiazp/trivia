"use client";

import { useEffect, useRef } from "react";

// "¡Nuevo récord!" banner, shown when a result entered the top 5.
export function NewRecordBadge({ position }: { position: number }) {
  if (position < 0) return null;
  return (
    <p className="px-6 py-2 rounded-full bg-amber-300 text-amber-950 text-2xl font-black animate-slam [animation-delay:600ms]">
      🏆 {position === 0 ? "¡Nuevo récord!" : `¡Entraste al top 5! (puesto ${position + 1})`}
    </p>
  );
}

// Buttons at the end of a game: play again with the same setup, or go back
// to the setup screen.
export default function EndActions({
  onPlayAgain,
  onChangeSetup,
  dark = false,
}: {
  onPlayAgain: () => void;
  onChangeSetup: () => void;
  dark?: boolean;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => buttonRef.current?.focus(), []);
  return (
    <div className="flex flex-wrap justify-center gap-4">
      <button
        ref={buttonRef}
        className="px-10 py-5 text-2xl font-bold bg-green-500 text-white rounded-2xl shadow-lg hover:bg-green-600 focus:outline-none focus-visible:ring-8 focus-visible:ring-green-300"
        onClick={onPlayAgain}
      >
        Volver a jugar
      </button>
      <button
        className={`px-10 py-5 text-2xl font-bold rounded-2xl shadow-lg ${
          dark ? "bg-white/15 text-white hover:bg-white/25" : "bg-white text-violet-700 hover:bg-violet-50"
        }`}
        onClick={onChangeSetup}
      >
        Cambiar jugadores
      </button>
    </div>
  );
}
