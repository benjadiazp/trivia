"use client";
import { memo, useEffect, useRef } from "react";
import { motion, useAnimate } from "motion/react";
import { Word } from "@/types";
import { springPop } from "../ui/motion";

const LETTER_SIZE = 9; // % of the wheel's width
const RADIUS = 50 - LETTER_SIZE / 2 - 1; // % of the wheel's width, keeps letters (and the current one's zoom) inside

// Position of a letter's top-left corner, as a percentage of the wheel.
const calculatePosition = (index: number, total: number) => {
  const angle = (2 * Math.PI * index) / total - Math.PI / 2;
  return {
    left: 50 + RADIUS * Math.cos(angle) - LETTER_SIZE / 2,
    top: 50 + RADIUS * Math.sin(angle) - LETTER_SIZE / 2,
  };
};

// Colors and the darker "edge" under each bubble.
const LOOKS = {
  unanswered: { className: "bg-white border-violet-100 text-violet-700", edge: "#e4dcff" },
  current: { className: "bg-violet-500 border-violet-500 text-white", edge: "#6d28d9" },
  guessed: { className: "bg-emerald-500 border-emerald-500 text-white", edge: "#047857" },
  failed: { className: "bg-rose-500 border-rose-500 text-white", edge: "#be123c" },
};

const CURRENT_SCALE = 1.3;

// One letter of the wheel. Memoized: it only redraws when its own state or
// "current" flag changes, and then plays a small reaction.
const LetterBubble = memo(function LetterBubble({
  letter,
  state,
  isCurrent,
  index,
  total,
}: {
  letter: string;
  state: Word["state"];
  isCurrent: boolean;
  index: number;
  total: number;
}) {
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const previous = useRef({ state, isCurrent });

  useEffect(() => {
    const before = previous.current;
    previous.current = { state, isCurrent };
    if (!scope.current) return;
    if (state === "guessed" && before.state !== "guessed") {
      // Happy pop.
      animate(scope.current, { scale: [1, 1.45, 0.92, 1], rotate: [0, -12, 6, 0] }, { type: "tween", duration: 0.45, ease: "easeOut" });
    } else if (state === "failed" && before.state !== "failed") {
      // Shake it off.
      animate(scope.current, { x: [0, -7, 7, -5, 5, 0] }, { type: "tween", duration: 0.4, ease: "easeOut" });
    } else if (state === "unanswered" && before.isCurrent && !isCurrent) {
      // "Pasar": a small squish.
      animate(scope.current, { scaleX: [1, 1.25, 0.9, 1], scaleY: [1, 0.75, 1.1, 1] }, { type: "tween", duration: 0.4, ease: "easeOut" });
    }
  }, [state, isCurrent, animate, scope]);

  const look = state === "unanswered" ? (isCurrent ? LOOKS.current : LOOKS.unanswered) : LOOKS[state];
  const { left, top } = calculatePosition(index, total);

  return (
    <motion.div
      className={`absolute ${isCurrent ? "z-10" : ""}`}
      style={{ left: `${left}%`, top: `${top}%`, width: `${LETTER_SIZE}%`, height: `${LETTER_SIZE}%` }}
      // The letters pop in one after another at the start.
      initial={{ scale: 0, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ ...springPop, delay: index * 0.012 }}
    >
      <motion.div
        className="w-full h-full"
        animate={
          isCurrent && state === "unanswered"
            ? { scale: CURRENT_SCALE, y: [0, -5, 0] }
            : { scale: 1, y: 0 }
        }
        transition={
          isCurrent && state === "unanswered"
            ? { scale: springPop, y: { duration: 1.1, repeat: Infinity, ease: "easeInOut" } }
            : springPop
        }
      >
        <div
          ref={scope}
          className={`w-full h-full rounded-full border-2 flex items-center justify-center font-display font-extrabold leading-none text-[clamp(0.9rem,3vmin,2.3rem)] transition-colors duration-200 ${look.className}`}
          style={{ boxShadow: `0 4px 0 ${look.edge}` }}
        >
          {letter}
        </div>
      </motion.div>
    </motion.div>
  );
});

// The ring of letters. Memoized so the countdown in the center can redraw
// every 10 ms without touching the letters.
const WheelLetters = memo(function WheelLetters({
  words,
  currentWordIndex,
}: {
  words: Word[];
  currentWordIndex: number;
}) {
  return (
    <>
      {words.map((word, index) => (
        <LetterBubble
          key={word.letter}
          letter={word.letter}
          state={word.state}
          isCurrent={currentWordIndex === index}
          index={index}
          total={words.length}
        />
      ))}
    </>
  );
});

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
    <div className="relative aspect-square w-[min(88vw,52vh)] lg:w-[min(44vw,80vh)] shrink-0">
      {/* Soft disc behind the center, like a sticker */}
      <div className="absolute inset-[17%] rounded-full bg-white border-2 border-violet-100 shadow-card" />
      <div className="absolute inset-[17%] flex items-center justify-center">{children}</div>
      <WheelLetters words={words} currentWordIndex={currentWordIndex} />
    </div>
  );
}
