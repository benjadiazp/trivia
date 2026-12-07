"use client";

import { useEffect, useRef, useState } from "react";
import { rating } from "../spokenText.mjs";
import { Word } from "@/types";
import { celebrateCorrect, celebratePrize } from "../celebrate";
import { playSfx } from "../sfx";
import { NewRecordBadge } from "../trivia/EndActions";
import { motion } from "motion/react";
import Button from "../ui/Button";
import { fadeUp, popIn, slam, springPop, stagger } from "../ui/motion";

const COUNT_DURATION_MS = 1500;

// Letter chips colored by result, each with its darker edge.
const CHIP_LOOKS: Record<Word["state"], { className: string; edge: string }> = {
  guessed: { className: "bg-emerald-500 border-emerald-500 text-white", edge: "#047857" },
  failed: { className: "bg-rose-500 border-rose-500 text-white", edge: "#be123c" },
  unanswered: { className: "bg-white border-violet-100 text-violet-400", edge: "#e4dcff" },
};

// End of the rosco, a big card over the game: the score counts up, then the rating and
// confetti appear, followed by the words that were missed and their
// definitions.
export default function RoscoFinale({
  words,
  timedOut,
  secondsLeft,
  playerName,
  recordPosition,
  actions,
}: {
  words: Word[];
  timedOut: boolean;
  secondsLeft: number;
  playerName?: string; // shown in team games
  recordPosition: number; // -1 if not a record
  actions: { label: string; onClick: () => void }[];
}) {
  const guessed = words.filter((w) => w.state === "guessed").length;
  const failed = words.filter((w) => w.state === "failed").length;
  const unanswered = words.length - guessed - failed;
  const missed = words.filter((w) => w.state !== "guessed");

  const [shown, setShown] = useState(0);
  const [countDone, setCountDone] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (timedOut) playSfx("timeUp");
  }, [timedOut]);

  // A blip for each point while the score counts up.
  useEffect(() => {
    if (shown > 0) playSfx("blip");
  }, [shown]);

  // Count the score up from 0, starting once the title has landed.
  useEffect(() => {
    let frame = 0;
    const delay = setTimeout(() => {
      const start = performance.now();
      const tick = (now: number) => {
        const progress = Math.min(1, (now - start) / COUNT_DURATION_MS);
        setShown(Math.round(guessed * progress));
        if (progress < 1) {
          frame = requestAnimationFrame(tick);
        } else {
          setCountDone(true);
        }
      };
      frame = requestAnimationFrame(tick);
    }, 700);
    return () => {
      clearTimeout(delay);
      cancelAnimationFrame(frame);
    };
  }, [guessed]);

  useEffect(() => {
    if (!countDone) return;
    if (guessed === words.length) {
      celebratePrize();
      playSfx("fanfare");
    } else if (guessed / words.length >= 0.6) {
      celebrateCorrect();
      playSfx("fanfare");
    } else {
      playSfx("correct");
    }
    buttonRef.current?.focus();
  }, [countDone, guessed, words.length]);

  // Pieces below the score wait (hidden, keeping their space) until the count
  // finishes, then reveal one after another.
  const reveal = countDone ? "show" : "hidden";

  return (
    <div
      className="fixed inset-0 z-40 overflow-y-auto bg-cream/90 animate-fade-in"
      role="dialog"
      aria-labelledby="finale-title"
    >
      <div className="min-h-full flex items-center justify-center p-4 pt-16 md:p-6 md:pt-16">
        <motion.div
          initial={{ opacity: 0, y: 40, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={springPop}
          className="card w-full max-w-4xl flex flex-col items-center gap-4 md:gap-5 p-6 md:p-10 text-center"
        >
          {playerName && (
            <motion.p
              initial="hidden"
              animate="show"
              variants={popIn}
              className="px-6 py-2 rounded-full bg-violet-500 text-white font-display font-extrabold text-2xl shadow-[0_5px_0_#6d28d9]"
            >
              {playerName}
            </motion.p>
          )}
          <motion.h2
            id="finale-title"
            initial="hidden"
            animate="show"
            variants={slam}
            className="title text-5xl md:text-7xl leading-tight"
          >
            {timedOut ? "¡Se acabó el tiempo!" : "¡Rosco completado!"}
          </motion.h2>

          <div className="flex items-baseline gap-3 font-display">
            <motion.span
              key={countDone ? "done" : "counting"}
              initial={countDone ? { scale: 1.4 } : false}
              animate={{ scale: 1 }}
              transition={{ type: "spring", stiffness: 380, damping: 14 }}
              className={`inline-block text-8xl md:text-9xl font-extrabold leading-none tabular-nums transition-colors duration-300 ${
                countDone ? "text-emerald-500" : "text-violet-600"
              }`}
            >
              {shown}
            </motion.span>
            <span className="text-3xl md:text-4xl font-bold text-ink-soft">de {words.length}</span>
          </div>

          <motion.p
            initial="hidden"
            animate={reveal}
            variants={popIn}
            className={`font-display font-extrabold text-4xl md:text-5xl text-amber-500 ${
              countDone ? "" : "invisible"
            }`}
          >
            {rating(guessed, words.length)}
          </motion.p>

          <motion.div
            initial="hidden"
            animate={reveal}
            variants={stagger(0.08, 0.1)}
            className={`flex flex-wrap justify-center gap-3 text-lg md:text-xl font-bold ${
              countDone ? "" : "invisible"
            }`}
          >
            <motion.span variants={fadeUp} className="px-4 py-1.5 rounded-full bg-emerald-50 text-emerald-700 border-2 border-emerald-100">
              ✅ {guessed} {guessed === 1 ? "acierto" : "aciertos"}
            </motion.span>
            <motion.span variants={fadeUp} className="px-4 py-1.5 rounded-full bg-rose-50 text-rose-700 border-2 border-rose-100">
              ❌ {failed} {failed === 1 ? "fallo" : "fallos"}
            </motion.span>
            {unanswered > 0 && (
              <motion.span variants={fadeUp} className="px-4 py-1.5 rounded-full bg-violet-50 text-violet-700 border-2 border-violet-100">
                ⏭️ {unanswered} sin responder
              </motion.span>
            )}
            {!timedOut && (
              <motion.span variants={fadeUp} className="px-4 py-1.5 rounded-full bg-sky-50 text-sky-700 border-2 border-sky-100">
                ⏱️ {Math.ceil(secondsLeft)} s de sobra
              </motion.span>
            )}
          </motion.div>

          {/* Every letter, colored by result */}
          <motion.div
            initial="hidden"
            animate={reveal}
            variants={stagger(0.03, 0.3)}
            className={`flex flex-wrap justify-center gap-2 max-w-3xl ${countDone ? "" : "invisible"}`}
          >
            {words.map((word) => {
              const look = CHIP_LOOKS[word.state];
              return (
                <motion.span
                  key={word.letter}
                  variants={popIn}
                  className={`w-10 h-10 rounded-full border-2 flex items-center justify-center font-display font-extrabold text-lg leading-none ${look.className}`}
                  style={{ boxShadow: `0 3px 0 ${look.edge}` }}
                >
                  {word.letter}
                </motion.span>
              );
            })}
          </motion.div>

          {/* Review: every word that was missed or skipped, with its
              definition, so the room learns the answers. */}
          {missed.length > 0 && (
            <motion.div
              initial="hidden"
              animate={reveal}
              variants={stagger(0.03, 0.6)}
              className={`w-full max-w-4xl ${countDone ? "" : "invisible"}`}
            >
              <motion.p variants={fadeUp} className="text-xl font-display font-bold text-ink-soft mb-3">
                Las palabras que faltaron
              </motion.p>
              <ul className="grid grid-cols-1 md:grid-cols-2 gap-2 text-left">
                {missed.map((word) => (
                  <motion.li
                    key={word.letter}
                    variants={popIn}
                    className="flex items-start gap-3 px-4 py-2.5 rounded-2xl bg-white border-2 border-violet-100 shadow-soft"
                  >
                    <span
                      className={`shrink-0 w-9 h-9 mt-0.5 rounded-full border-2 grid place-items-center font-display font-extrabold text-lg leading-none ${CHIP_LOOKS[word.state].className}`}
                    >
                      {word.letter}
                    </span>
                    <span className="leading-snug">
                      <strong className="font-display text-xl text-violet-700">{word.word}</strong>
                      <span className="block text-base text-ink-soft">{word.definition}</span>
                    </span>
                  </motion.li>
                ))}
              </ul>
            </motion.div>
          )}

          {countDone && <NewRecordBadge position={recordPosition} />}

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={countDone ? { opacity: 1, y: 0 } : { opacity: 0, y: 20 }}
            transition={{ ...springPop, delay: countDone ? 0.9 : 0 }}
            className={`mt-2 flex flex-wrap justify-center gap-4 ${countDone ? "" : "invisible"}`}
          >
            {actions.map((action, i) => (
              <Button
                key={action.label}
                ref={i === 0 ? buttonRef : undefined}
                variant={i === 0 ? "green" : "white"}
                size="xl"
                onClick={action.onClick}
              >
                {action.label}
              </Button>
            ))}
          </motion.div>
        </motion.div>
      </div>
    </div>
  );
}
