"use client";

import { useEffect, useRef } from "react";
import { motion } from "motion/react";
import { CheckIcon, ClockIcon, XMarkIcon } from "@heroicons/react/24/solid";
import Button from "../ui/Button";
import { springPop } from "../ui/motion";

// The overlay waits this long so everyone first sees which answer was
// correct; everything inside lands within ~600 ms after it.
const APPEAR = 1.2;

// Shown on top of the question after a wrong answer or a time-out. It waits a
// moment before appearing, so everyone first sees which answer was correct.
// - dramatic (individual game over): the title drops in and the card gives a
//   little shake.
// - otherwise (teams, the game goes on): the same card, calmer.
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

  const timeUp = title.toLowerCase().includes("tiempo");
  const Icon = timeUp ? ClockIcon : XMarkIcon;
  const at = (delay: number) => ({ ...springPop, delay: APPEAR + delay });

  return (
    <motion.div
      className="fixed inset-0 z-40 flex items-center justify-center p-6 bg-cream/80 backdrop-blur-xs"
      role="alertdialog"
      aria-labelledby="lost-title"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25, delay: APPEAR }}
    >
      {/* Gentle shake once the title has landed (game over only). */}
      <motion.div
        className="w-full max-w-2xl"
        animate={dramatic ? { x: [0, -12, 12, -8, 8, -3, 0] } : undefined}
        transition={{ type: "tween", ease: "easeInOut", duration: 0.45, delay: APPEAR + 0.4 }}
      >
        <motion.div
          className="relative flex flex-col items-center gap-4 px-8 pt-16 pb-9 text-center rounded-[2.5rem] bg-white border-2 border-rose-100"
          style={{ boxShadow: "0 8px 0 #fecdd3, 0 30px 60px -30px rgba(190, 18, 60, 0.4)" }}
          initial={{ opacity: 0, scale: 0.8, y: 40 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 340, damping: 22, delay: APPEAR }}
        >
          {/* Sad-but-friendly badge on the top edge of the card. */}
          <motion.div
            aria-hidden
            className="absolute -top-12 flex h-24 w-24 items-center justify-center rounded-full bg-rose-400 border-4 border-white text-white"
            style={{ boxShadow: "0 6px 0 #e11d48" }}
            initial={{ scale: 0, rotate: 60 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: "spring", stiffness: 420, damping: 14, delay: APPEAR + 0.1 }}
          >
            <Icon className="h-14 w-14" />
          </motion.div>

          {/* The title drops from above and wobbles into place. */}
          <motion.h2
            id="lost-title"
            className={`font-display font-extrabold leading-tight text-rose-500 wrap-break-word ${
              dramatic ? "text-6xl md:text-8xl" : "text-5xl md:text-7xl"
            }`}
            style={{ textShadow: "0 5px 0 #ffe4e6" }}
            initial={{ opacity: 0, y: -70, rotate: -10 }}
            animate={{ opacity: 1, y: 0, rotate: 0 }}
            transition={{ type: "spring", stiffness: 300, damping: 11, delay: APPEAR + 0.08 }}
          >
            {title}
          </motion.h2>

          <motion.div
            className="flex flex-col items-center gap-2"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={at(0.25)}
          >
            <p className="text-xl md:text-2xl font-bold text-ink-soft">La respuesta correcta era</p>
            <motion.p
              className="flex items-center gap-3 px-6 py-3 rounded-full bg-emerald-50 border-2 border-emerald-200 text-emerald-700 font-display font-extrabold text-3xl md:text-4xl"
              style={{ boxShadow: "0 5px 0 #a7f3d0" }}
              initial={{ opacity: 0, scale: 0.5 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ type: "spring", stiffness: 420, damping: 13, delay: APPEAR + 0.32 }}
            >
              <CheckIcon aria-hidden className="h-8 w-8 shrink-0 text-emerald-500" />
              <strong>{correctAnswer}</strong>
            </motion.p>
          </motion.div>

          {message && (
            <motion.p
              className="px-5 py-2 rounded-2xl bg-amber-50 border-2 border-amber-200 text-2xl md:text-3xl font-display font-bold text-amber-800"
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={at(0.4)}
            >
              {message}
            </motion.p>
          )}

          <motion.div
            className="mt-2 flex flex-wrap justify-center gap-4"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={at(0.46)}
          >
            {actions.map((action, i) => (
              <Button
                key={action.label}
                ref={i === 0 ? buttonRef : undefined}
                variant={i === 0 ? "primary" : "white"}
                size="lg"
                onClick={action.onClick}
              >
                {action.label}
              </Button>
            ))}
          </motion.div>
        </motion.div>
      </motion.div>
    </motion.div>
  );
}
