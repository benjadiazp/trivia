"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { celebratePrize } from "../celebrate";
import { playSfx } from "../sfx";
import EndActions, { NewRecordBadge } from "./EndActions";
import AnimatedNumber from "../ui/AnimatedNumber";
import { slam, springPop } from "../ui/motion";

export type TeamResult = {
  name: string;
  score: number;
  correct: number;
  answered: number;
};

// End of a team game: scoreboard and the winner.
export default function TeamsFinale({
  teams,
  recordPosition,
  onPlayAgain,
  onChangeSetup,
}: {
  teams: TeamResult[];
  recordPosition: number;
  onPlayAgain: () => void;
  onChangeSetup: () => void;
}) {
  const sorted = [...teams].sort((a, b) => b.score - a.score);
  const tie = sorted.length > 1 && sorted[0].score === sorted[1].score;

  useEffect(() => {
    celebratePrize();
    playSfx("fanfare");
  }, []);

  // The scores count up from 0 once the cards are in.
  const [counting, setCounting] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setCounting(true), 350);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-8 p-6 pt-20 text-center">
      <motion.h1
        className="title text-6xl md:text-8xl leading-tight"
        initial="hidden"
        animate="show"
        variants={slam}
      >
        {tie ? "¡Empate!" : `¡Gana ${sorted[0].name}!`}
      </motion.h1>
      <div className="flex flex-wrap items-end justify-center gap-6">
        {sorted.map((team, i) => {
          const winner = i === 0 && !tie;
          return (
            <motion.div
              key={team.name}
              className={`w-72 px-6 pt-5 pb-6 rounded-[2rem] border-2 ${
                winner ? "bg-amber-50 border-amber-200" : "bg-white border-violet-100"
              }`}
              style={{
                boxShadow: winner
                  ? "0 8px 0 #fcd34d, 0 30px 50px -28px rgba(180, 83, 9, 0.55)"
                  : "0 6px 0 #ebe5ff, 0 18px 40px -22px rgba(91, 70, 190, 0.45)",
              }}
              initial={{ opacity: 0, y: 80, scale: 0.85 }}
              animate={{ opacity: 1, y: winner ? -14 : 0, scale: winner ? 1.05 : 1 }}
              transition={{ type: "spring", stiffness: 260, damping: 18, delay: 0.15 + i * 0.12 }}
            >
              <motion.div
                className="text-6xl"
                initial={{ scale: 0, rotate: -30 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: "spring", stiffness: 420, damping: 10, delay: 0.3 + i * 0.12 }}
              >
                {/* The trophy keeps hopping happily. */}
                <motion.span
                  className="inline-block"
                  animate={winner ? { y: [0, -14, 0, -6, 0] } : undefined}
                  transition={{
                    type: "tween",
                    ease: "easeOut",
                    duration: 0.8,
                    repeat: Infinity,
                    repeatDelay: 1.2,
                    delay: 0.7,
                  }}
                >
                  {winner ? "🏆" : "⭐"}
                </motion.span>
              </motion.div>
              <div
                className={`mt-1 font-display text-3xl font-extrabold truncate ${
                  winner ? "text-amber-800" : "text-violet-700"
                }`}
              >
                {team.name}
              </div>
              <div
                className={`font-display text-6xl font-extrabold my-1 ${
                  winner ? "text-amber-500" : "text-violet-500"
                }`}
              >
                <AnimatedNumber value={counting ? team.score : 0} />
              </div>
              <motion.div
                className={`inline-block px-4 py-1 rounded-full text-lg font-bold ${
                  winner ? "bg-amber-100 text-amber-800" : "bg-violet-50 text-ink-soft"
                }`}
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ ...springPop, delay: 0.45 + i * 0.12 }}
              >
                {team.correct} de {team.answered} correctas
              </motion.div>
            </motion.div>
          );
        })}
      </div>
      <NewRecordBadge position={recordPosition} />
      <EndActions onPlayAgain={onPlayAgain} onChangeSetup={onChangeSetup} />
    </div>
  );
}
