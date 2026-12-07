"use client";

// Full-screen "game over" shown on top of the question. It waits a moment
// before appearing, so everyone first sees which answer was correct.
export default function LostOverlay({
  timedOut,
  correctAnswer,
  questionNumber,
  totalQuestions,
  onPlayAgain,
}: {
  timedOut: boolean;
  correctAnswer: string;
  questionNumber: number;
  totalQuestions: number;
  onPlayAgain: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-6 p-8 text-center bg-red-950/90 backdrop-blur-sm animate-fade-in [animation-delay:1200ms]"
      role="alertdialog"
      aria-labelledby="lost-title"
    >
      <h2
        id="lost-title"
        className="text-7xl md:text-9xl font-black text-white drop-shadow-[0_6px_0_rgba(127,29,29,1)] animate-slam [animation-delay:1400ms]"
      >
        {timedOut ? "¡Se acabó el tiempo!" : "¡Perdiste!"}
      </h2>
      <p className="text-2xl md:text-4xl text-red-100 animate-fade-in [animation-delay:2000ms]">
        La respuesta correcta era{" "}
        <strong className="text-white">{correctAnswer}</strong>
      </p>
      <p className="text-xl md:text-2xl text-red-200 animate-fade-in [animation-delay:2200ms]">
        Llegaste a la pregunta {questionNumber} de {totalQuestions}
      </p>
      <button
        className="mt-4 px-12 py-6 text-3xl font-bold bg-white text-red-700 rounded-2xl shadow-xl hover:scale-105 transition-transform animate-fade-in [animation-delay:2400ms]"
        onClick={onPlayAgain}
      >
        Volver a jugar
      </button>
    </div>
  );
}
