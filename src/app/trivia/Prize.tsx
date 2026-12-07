"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { celebratePrize } from "../celebrate";
import Image from "next/image";
import { Prize as PrizeType } from "@/data/prizes";
import EndActions, { NewRecordBadge } from "./EndActions";
import { springPop } from "../ui/motion";

// Little hearts and stars floating around the photo frame.
const SPARKLES = [
  { char: "♥", className: "-left-10 top-[8%] text-rose-400 text-5xl", delay: 0.35, bob: "0s" },
  { char: "★", className: "-right-12 top-[2%] text-amber-400 text-6xl", delay: 0.42, bob: "-1.5s" },
  { char: "✦", className: "-left-14 bottom-[18%] text-violet-400 text-4xl", delay: 0.5, bob: "-3s" },
  { char: "♥", className: "-right-10 bottom-[10%] text-pink-400 text-4xl", delay: 0.56, bob: "-4.5s" },
  { char: "✿", className: "left-[40%] -bottom-12 text-sky-400 text-4xl", delay: 0.62, bob: "-2s" },
];

// End of an individual game with a prize: either the player answered every
// question, or they lost after securing a safe level.
export default function Prize({
  prize,
  title,
  summary,
  recordPosition,
  onPlayAgain,
  onChangeSetup,
}: {
  prize: PrizeType;
  title: string; // "¡Ganaste un oso!" or "¡Te llevas una paloma!"
  summary: string; // e.g. "12 de 15 · 1.540 puntos"
  recordPosition: number; // -1 if not a record
  onPlayAgain: () => void;
  onChangeSetup: () => void;
}) {
  const [photoFailed, setPhotoFailed] = useState(false);
  useEffect(() => celebratePrize(), []);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-5 p-6 pt-20">
      <motion.p
        className="title text-5xl md:text-7xl text-center leading-tight"
        initial={{ opacity: 0, scale: 0.4, rotate: -4 }}
        animate={{ opacity: 1, scale: 1, rotate: 0 }}
        transition={{ type: "spring", stiffness: 380, damping: 14 }}
      >
        {title}
      </motion.p>

      <div className="relative my-2">
        {SPARKLES.map((s, i) => (
          <motion.span
            key={i}
            aria-hidden
            className={`pointer-events-none absolute ${s.className}`}
            initial={{ opacity: 0, scale: 0 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ ...springPop, delay: s.delay }}
          >
            <span className="inline-block motion-safe:animate-bob" style={{ animationDelay: s.bob }}>
              {s.char}
            </span>
          </motion.span>
        ))}

        {/* Photo in a chunky white frame that pops in with a little tilt. */}
        <motion.div
          className="relative p-3 rounded-[2.75rem] bg-white border-2 border-violet-100"
          style={{ boxShadow: "0 10px 0 #ddd6fe, 0 34px 60px -30px rgba(91, 70, 190, 0.5)" }}
          initial={{ opacity: 0, scale: 0.5, rotate: -14 }}
          animate={{ opacity: 1, scale: 1, rotate: -3 }}
          transition={{ type: "spring", stiffness: 260, damping: 13, delay: 0.12 }}
        >
          {photoFailed ? (
            <div
              className="h-[45vmin] w-[45vmin] rounded-[2.25rem] bg-violet-50 flex items-center justify-center text-[25vmin]"
              role="img"
              aria-label={prize.name}
            >
              {prize.emoji}
            </div>
          ) : (
            <Image
              src={prize.src}
              alt={`Foto de ${prize.name}`}
              width={800}
              height={800}
              // Photos are already 800×800 WebP; serving them as-is lets the
              // browser preload the exact file ahead of time.
              unoptimized
              priority
              className="rounded-[2.25rem] h-[45vmin] w-[45vmin] object-cover"
              onError={() => setPhotoFailed(true)}
            />
          )}
          {/* Sticker with the animal's emoji on the frame's corner. */}
          <motion.span
            aria-hidden
            className="absolute -top-5 -right-5 flex h-20 w-20 items-center justify-center rounded-full bg-amber-300 border-4 border-white text-4xl"
            style={{ boxShadow: "0 5px 0 #d97706" }}
            initial={{ scale: 0, rotate: -45 }}
            animate={{ scale: 1, rotate: 12 }}
            transition={{ type: "spring", stiffness: 420, damping: 12, delay: 0.4 }}
          >
            {prize.emoji}
          </motion.span>
        </motion.div>
      </div>

      <motion.p
        className="px-6 py-2 rounded-full bg-white border-2 border-violet-100 shadow-soft font-display text-2xl md:text-3xl font-bold text-violet-700"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...springPop, delay: 0.3 }}
      >
        {summary}
      </motion.p>
      <NewRecordBadge position={recordPosition} />
      <EndActions onPlayAgain={onPlayAgain} onChangeSetup={onChangeSetup} />
    </div>
  );
}
