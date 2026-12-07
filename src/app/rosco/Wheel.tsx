"use client";
import { Word } from "@/types";

const LETTER_SIZE = 9; // % of the wheel's width
const RADIUS = 50 - LETTER_SIZE / 2; // % of the wheel's width, keeps letters inside

// Position of a letter's top-left corner, as a percentage of the wheel.
const calculatePosition = (index: number, total: number) => {
  const angle = (2 * Math.PI * index) / total - Math.PI / 2;
  return {
    left: 50 + RADIUS * Math.cos(angle) - LETTER_SIZE / 2,
    top: 50 + RADIUS * Math.sin(angle) - LETTER_SIZE / 2,
  };
};

const letterClasses = (word: Word, isCurrent: boolean) => {
  if (word.state === "guessed") return "bg-green-500 border-green-600 text-white";
  if (word.state === "failed") return "bg-red-500 border-red-600 text-white";
  if (isCurrent)
    return "bg-blue-500 border-blue-600 text-white scale-125 ring-4 ring-blue-300 z-10";
  return "bg-white border-violet-300 text-violet-900";
};

export default function Wheel({
  words,
  currentWordIndex,
  children,
}: {
  words: Word[];
  currentWordIndex: number;
  children?: React.ReactNode; // shown in the center of the wheel
}) {
  return (
    <div className="relative aspect-square w-[min(85vw,55vh)] lg:w-[min(45vw,82vh)] shrink-0">
      <div className="absolute inset-[18%] flex items-center justify-center">
        {children}
      </div>
      {words.map((word, index) => {
        const { left, top } = calculatePosition(index, words.length);
        return (
          <div
            key={word.letter}
            className={`absolute rounded-full border-2 flex items-center justify-center font-bold text-[clamp(0.9rem,2.6vmin,2rem)] shadow transition-transform ${letterClasses(
              word,
              currentWordIndex === index
            )}`}
            style={{
              left: `${left}%`,
              top: `${top}%`,
              width: `${LETTER_SIZE}%`,
              height: `${LETTER_SIZE}%`,
            }}
          >
            {word.letter}
          </div>
        );
      })}
    </div>
  );
}
