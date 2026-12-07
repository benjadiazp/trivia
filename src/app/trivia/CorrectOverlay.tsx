"use client";

import { useEffect, useRef } from "react";

// Full-screen "correct" message with the button to continue, so it's always
// visible without scrolling. Appears after a short pause so the confetti and
// the green answer are seen first.
export default function CorrectOverlay({
  questionNumber,
  totalQuestions,
  isLastQuestion,
  onContinue,
}: {
  questionNumber: number;
  totalQuestions: number;
  isLastQuestion: boolean;
  onContinue: () => void;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  // Focus the button so the host can continue with Enter or Space.
  useEffect(() => buttonRef.current?.focus(), []);

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-6 p-8 text-center bg-green-950/80 backdrop-blur-sm animate-fade-in [animation-delay:700ms]"
      role="dialog"
      aria-labelledby="correct-title"
    >
      <h2
        id="correct-title"
        className="text-7xl md:text-9xl font-black text-white drop-shadow-[0_6px_0_rgba(20,83,45,1)] animate-pop [animation-delay:800ms]"
      >
        ¡Correcto!
      </h2>
      <p className="text-2xl md:text-3xl text-green-100 animate-fade-in [animation-delay:1000ms]">
        {isLastQuestion
          ? "¡Respondiste todas las preguntas!"
          : `Llevas ${questionNumber} de ${totalQuestions} preguntas`}
      </p>
      <button
        ref={buttonRef}
        className="mt-4 px-12 py-6 text-3xl font-bold bg-white text-green-700 rounded-2xl shadow-xl hover:scale-105 transition-transform focus:outline-none focus-visible:ring-8 focus-visible:ring-green-300 animate-fade-in [animation-delay:1100ms]"
        onClick={onContinue}
      >
        {isLastQuestion ? "Ver premio" : "Siguiente pregunta"}
      </button>
    </div>
  );
}
