"use client";
import { useEffect, useState } from "react";
import { GameState, Question as QuestionType } from "@/types";
import { useInterval } from "@mantine/hooks";
import { PauseIcon, PlayIcon } from "@heroicons/react/24/solid";
import { playSfx } from "../sfx";

const answerClasses = (
  index: number,
  question: QuestionType,
  gameState: GameState,
  selectedAnswer: number | null
) => {
  const revealed = gameState === "failed" || gameState === "correct";
  if (!revealed) {
    return "bg-violet-600 hover:bg-violet-700 hover:scale-[1.02] cursor-pointer";
  }
  if (index === question.correctAnswerIndex) {
    return "bg-green-500 ring-4 ring-green-300 animate-pop";
  }
  if (index === selectedAnswer) {
    return "bg-red-500 animate-shake";
  }
  return "bg-violet-600 opacity-40";
};

export default function Question({
  question,
  onAnswer,
  onTimeout,
  onUrgentChange,
  gameState,
  setGameState,
}: {
  question: QuestionType;
  // secondsUsed: question time spent before answering (pauses excluded)
  onAnswer: (isCorrect: boolean, secondsUsed: number) => void;
  onTimeout: () => void;
  onUrgentChange: (urgent: boolean) => void; // last 10 seconds
  gameState: GameState;
  setGameState: (gameState: GameState) => void;
}) {
  const totalTime = question.time ?? 60;
  const [seconds, setSeconds] = useState(totalTime);
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const interval = useInterval(
    () => setSeconds((s) => (s > 0 ? s - 0.01 : 0)),
    10
  );

  // Reset only when the question itself changes: 50/50 creates a new object
  // for the same question and must not refill the timer.
  useEffect(() => {
    setSeconds(totalTime);
    setSelectedAnswer(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question._id]);

  useEffect(() => {
    if (gameState === "playing") {
      interval.start();
    } else {
      interval.stop();
    }
  }, [gameState]);

  useEffect(() => {
    if (seconds === 0 && gameState === "playing") onTimeout();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seconds]);

  // Tick once per second during the last 10 seconds.
  const wholeSeconds = Math.ceil(seconds);
  const urgent = wholeSeconds <= 10;
  useEffect(() => {
    onUrgentChange(urgent);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urgent]);
  useEffect(() => {
    if (gameState === "playing" && wholeSeconds <= 10 && wholeSeconds > 0) {
      playSfx("tick");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wholeSeconds]);

  const remaining = Math.max(0, Math.min(1, seconds / totalTime));
  const barColor =
    remaining > 0.5
      ? "bg-green-500"
      : remaining > 0.2
      ? "bg-amber-400"
      : "bg-red-500";

  return (
    <div className="w-full max-w-6xl flex flex-col gap-4">
      {/* Timer */}
      <div className="flex items-center gap-4">
        <div className="flex-1 h-5 rounded-full bg-violet-200 overflow-hidden">
          <div
            className={`h-full rounded-full ${barColor}`}
            style={{ width: `${remaining * 100}%` }}
          />
        </div>
        <p
          className={`w-16 text-right text-4xl font-bold tabular-nums ${
            remaining <= 0.2 ? "text-red-600" : "text-violet-900"
          }`}
        >
          {Math.ceil(seconds)}
        </p>
        {gameState === "playing" && (
          <button
            className="h-10 w-10 text-violet-400 hover:text-violet-700"
            onClick={() => setGameState("paused")}
          >
            <span className="sr-only">Pausar</span>
            <PauseIcon />
          </button>
        )}
        {gameState === "paused" && (
          <button
            className="h-10 w-10 text-violet-400 hover:text-violet-700"
            onClick={() => setGameState("playing")}
          >
            <span className="sr-only">Reanudar</span>
            <PlayIcon />
          </button>
        )}
      </div>

      {/* Question */}
      <h2
        className={`text-3xl md:text-5xl font-bold text-center leading-tight ${
          gameState === "failed" ? "text-red-600" : "text-violet-950"
        }`}
      >
        {question.question}
      </h2>

      {/* Answers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {question.answers.map((alternative, index) => (
          <button
            key={index}
            disabled={gameState !== "playing"}
            className={`flex items-center gap-4 p-4 md:px-6 md:py-4 rounded-2xl text-left text-white text-2xl md:text-3xl font-semibold shadow-lg transition-transform disabled:cursor-default ${answerClasses(
              index,
              question,
              gameState,
              selectedAnswer
            )}`}
            onClick={() => {
              setSelectedAnswer(index);
              onAnswer(index === question.correctAnswerIndex, totalTime - seconds);
            }}
          >
            <span className="shrink-0 w-12 h-12 rounded-full bg-white/20 flex items-center justify-center font-bold">
              {String.fromCharCode(65 + index)}
            </span>
            <span data-answer>
              {gameState === "paused" ? "???" : alternative}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
