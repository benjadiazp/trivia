"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { fadeUp, slam, springPop, stagger } from "./ui/motion";

const games = [
  {
    href: "/trivia",
    title: "Trivia",
    emoji: "❓",
    description: "15 preguntas bíblicas, cada vez más difíciles",
    accent: "from-option-a/30 via-stage-700/40 to-option-b/30",
  },
  {
    href: "/rosco",
    title: "Rosco",
    emoji: "🔤",
    description: "Una palabra por cada letra, contra el reloj",
    accent: "from-gold-400/30 via-stage-700/40 to-option-d/25",
  },
];

const MotionLink = motion.create(Link);

export default function Landing() {
  return (
    <motion.main
      className="min-h-screen flex flex-col items-center justify-center gap-12 p-8 text-center"
      initial="hidden"
      animate="show"
      variants={stagger(0.12)}
    >
      <motion.div variants={fadeUp} className="flex flex-col items-center gap-3">
        <span className="px-4 py-1 rounded-full glass text-sm font-semibold uppercase tracking-[0.3em] text-gold-300">
          Noche de juegos
        </span>
        <motion.h1 variants={slam} className="font-display font-extrabold text-6xl md:text-8xl leading-none text-gold">
          ¿A qué jugamos?
        </motion.h1>
      </motion.div>

      <div className="flex flex-col md:flex-row gap-8">
        {games.map((game, i) => (
          <MotionLink
            key={game.href}
            href={game.href}
            variants={fadeUp}
            whileHover={{ y: -10, rotate: i === 0 ? -2 : 2, scale: 1.03 }}
            whileTap={{ scale: 0.97 }}
            transition={springPop}
            className="group relative w-80 overflow-hidden rounded-[2rem] glass p-8 flex flex-col items-center gap-3"
          >
            <span
              aria-hidden
              className={`absolute inset-0 -z-10 bg-gradient-to-br ${game.accent} opacity-70 transition-opacity group-hover:opacity-100`}
            />
            <motion.span
              className="text-8xl drop-shadow-[0_8px_24px_rgba(0,0,0,0.4)]"
              animate={{ y: [0, -10, 0], rotate: [0, i === 0 ? 6 : -6, 0] }}
              transition={{ duration: 3 + i, repeat: Infinity, ease: "easeInOut" }}
            >
              {game.emoji}
            </motion.span>
            <span className="font-display font-extrabold text-5xl">{game.title}</span>
            <span className="text-lg text-white/75">{game.description}</span>
            <span className="mt-2 px-5 py-2 rounded-full bg-gold-400 text-stage-950 font-display font-extrabold text-lg shadow-glow-gold transition-transform group-hover:scale-110">
              Jugar ▸
            </span>
          </MotionLink>
        ))}
      </div>
    </motion.main>
  );
}
