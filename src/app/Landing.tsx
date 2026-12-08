"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { fadeUp, slam, springPop, stagger } from "./ui/motion";
import SaveOffline from "./OfflineSupport";

const games = [
  {
    href: "/trivia",
    title: "Trivia",
    emoji: "❓",
    description: "15 preguntas bíblicas, cada vez más difíciles",
    bubble: "bg-rose-100",
    edge: "#fecdd3",
  },
  {
    href: "/rosco",
    title: "Rosco",
    emoji: "🔤",
    description: "Una palabra por cada letra, contra el reloj",
    bubble: "bg-sky-100",
    edge: "#bae6fd",
  },
  {
    href: "/quien-soy",
    title: "¿Quién soy?",
    emoji: "🕵️",
    description: "Adivina el personaje con la menor cantidad de pistas",
    bubble: "bg-amber-100",
    edge: "#fde68a",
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
      <motion.h1 variants={slam} className="title text-6xl md:text-8xl leading-none">
        ¿A qué jugamos?
      </motion.h1>

      <div className="flex flex-col lg:flex-row gap-8">
        {games.map((game, i) => (
          <MotionLink
            key={game.href}
            href={game.href}
            variants={fadeUp}
            whileHover={{ y: -8, rotate: i % 2 === 0 ? -2 : 2 }}
            whileTap={{ scale: 0.97, y: 2 }}
            transition={springPop}
            className="group w-80 rounded-4xl border-2 border-violet-100 bg-white p-8 flex flex-col items-center gap-3"
            style={{ boxShadow: `0 8px 0 ${game.edge}, 0 24px 40px -24px rgba(91, 70, 190, 0.45)` }}
          >
            <motion.span
              className={`grid place-items-center w-28 h-28 rounded-full text-7xl ${game.bubble}`}
              animate={{ y: [0, -8, 0], rotate: [0, i % 2 === 0 ? 6 : -6, 0] }}
              transition={{ duration: 3 + i, repeat: Infinity, ease: "easeInOut" }}
            >
              {game.emoji}
            </motion.span>
            <span className="font-display font-extrabold text-[2.6rem] leading-tight whitespace-nowrap text-ink">{game.title}</span>
            <span className="text-lg text-ink-soft">{game.description}</span>
            <span className="mt-2 px-6 py-2 rounded-full bg-violet-500 text-white font-display font-extrabold text-lg shadow-[0_4px_0_#6d28d9] transition-transform group-hover:scale-110">
              ¡Jugar!
            </span>
          </MotionLink>
        ))}
      </div>

      <motion.section variants={fadeUp} className="flex flex-col items-center gap-3">
        <h2 className="font-display font-extrabold text-3xl text-violet-600">📖 Estudio</h2>
        <div className="flex flex-col md:flex-row gap-4">
          {[
            { href: "/estudio/genealogia", emoji: "🌳", bubble: "bg-emerald-100", title: "Genealogía", text: "Quién es quién en la familia, y cuándo vivió" },
            { href: "/estudio/mapa", emoji: "🗺️", bubble: "bg-sky-100", title: "Mapa bíblico", text: "Dónde pasó cada cosa: viajes y línea del tiempo" },
          ].map((tool) => (
            <MotionLink
              key={tool.href}
              href={tool.href}
              whileHover={{ y: -4 }}
              whileTap={{ scale: 0.97 }}
              transition={springPop}
              className="flex items-center gap-4 px-6 py-4 rounded-3xl bg-white border-2 border-violet-100 shadow-soft text-left"
            >
              <span className={`grid place-items-center w-14 h-14 rounded-full text-3xl ${tool.bubble}`}>{tool.emoji}</span>
              <span>
                <span className="block font-display font-extrabold text-2xl text-ink">{tool.title}</span>
                <span className="block text-ink-soft">{tool.text}</span>
              </span>
            </MotionLink>
          ))}
        </div>
      </motion.section>

      <SaveOffline />
    </motion.main>
  );
}
