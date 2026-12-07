"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { CheckIcon } from "@heroicons/react/24/solid";
import { Points } from "./scoring";
import Button from "../ui/Button";
import AnimatedNumber from "../ui/AnimatedNumber";
import { springPop } from "../ui/motion";

// The overlay waits this long so the confetti and the green answer are seen
// first; everything inside lands within ~600 ms after it.
const APPEAR = 0.7;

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

  // The points count up from 0 once the card is on screen.
  const [counting, setCounting] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setCounting(true), (APPEAR + 0.25) * 1000);
    return () => clearTimeout(timer);
  }, []);

  const chips = [
    { text: `${points.base} base`, className: "bg-violet-50 text-violet-700 border-violet-200" },
    points.speed > 0 && {
      text: `+${points.speed} rapidez ⚡`,
      className: "bg-sky-50 text-sky-700 border-sky-200",
    },
    points.streak > 0 && {
      text: `+${points.streak} racha 🔥`,
      className: "bg-orange-50 text-orange-700 border-orange-200",
    },
  ].filter((chip): chip is { text: string; className: string } => Boolean(chip));

  const at = (delay: number) => ({ ...springPop, delay: APPEAR + delay });

  return (
    <motion.div
      className="fixed inset-0 z-40 flex items-center justify-center p-6 bg-cream/80 backdrop-blur-xs"
      role="dialog"
      aria-labelledby="correct-title"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25, delay: APPEAR }}
    >
      <motion.div
        className="relative w-full max-w-2xl flex flex-col items-center gap-4 px-8 pt-16 pb-9 text-center rounded-[2.5rem] bg-white border-2 border-emerald-100"
        style={{ boxShadow: "0 8px 0 #a7f3d0, 0 30px 60px -30px rgba(4, 120, 87, 0.45)" }}
        initial={{ opacity: 0, scale: 0.7, y: 60 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 380, damping: 20, delay: APPEAR }}
      >
        {/* Happy check badge sitting on the top edge of the card. */}
        <motion.div
          aria-hidden
          className="absolute -top-12 flex h-24 w-24 items-center justify-center rounded-full bg-emerald-400 border-4 border-white text-white"
          style={{ boxShadow: "0 6px 0 #059669" }}
          initial={{ scale: 0, rotate: -90 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: "spring", stiffness: 420, damping: 14, delay: APPEAR + 0.12 }}
        >
          <CheckIcon className="h-14 w-14" />
        </motion.div>

        <motion.h2
          id="correct-title"
          className="font-display font-extrabold text-5xl md:text-7xl leading-tight text-emerald-500 wrap-break-word"
          style={{ textShadow: "0 5px 0 #d1fae5" }}
          initial={{ opacity: 0, scale: 0.5 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={at(0.15)}
        >
          {title}
        </motion.h2>

        <motion.div
          className="font-display font-extrabold text-6xl md:text-7xl text-amber-500 leading-none"
          style={{ textShadow: "0 5px 0 #fde68a" }}
          initial={{ opacity: 0, scale: 0.4 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ type: "spring", stiffness: 380, damping: 12, delay: APPEAR + 0.22 }}
        >
          +<AnimatedNumber value={counting ? points.total : 0} />
        </motion.div>

        <div className="flex flex-wrap justify-center gap-2">
          {chips.map((chip, i) => (
            <motion.span
              key={chip.text}
              className={`px-4 py-1.5 rounded-full border-2 font-display font-bold text-lg md:text-xl ${chip.className}`}
              initial={{ opacity: 0, scale: 0.4, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={at(0.3 + i * 0.08)}
            >
              {chip.text}
            </motion.span>
          ))}
        </div>

        {streak >= 3 && (
          <motion.p
            className="font-display font-extrabold text-3xl md:text-4xl text-orange-500"
            initial={{ opacity: 0, scale: 1.8, rotate: -6 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 16, delay: APPEAR + 0.4 }}
          >
            <motion.span
              className="inline-block origin-bottom"
              animate={{ rotate: [0, -14, 12, -8, 6, 0], scale: [1, 1.15, 1, 1.1, 1, 1] }}
              transition={{
                type: "tween",
                ease: "easeInOut",
                duration: 0.8,
                repeat: Infinity,
                repeatDelay: 0.6,
                delay: APPEAR + 0.6,
              }}
            >
              🔥
            </motion.span>{" "}
            ¡Racha de {streak}!
          </motion.p>
        )}

        <motion.p
          className="text-2xl md:text-3xl font-bold text-ink-soft"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={at(0.42)}
        >
          {message}
        </motion.p>

        <motion.div
          className="mt-2"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={at(0.48)}
        >
          <Button ref={buttonRef} variant="green" size="lg" onClick={onContinue}>
            {continueLabel}
          </Button>
        </motion.div>
      </motion.div>
    </motion.div>
  );
}
