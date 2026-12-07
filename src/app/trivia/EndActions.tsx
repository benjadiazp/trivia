"use client";

import { useEffect, useRef } from "react";
import { motion } from "motion/react";
import Button from "../ui/Button";
import { slam } from "../ui/motion";

// "¡Nuevo récord!" banner, shown when a result entered the top 5.
export function NewRecordBadge({ position }: { position: number }) {
  if (position < 0) return null;
  return (
    <motion.p
      initial="hidden"
      animate="show"
      variants={slam}
      transition={{ delay: 0.6 }}
      className="px-6 py-2 rounded-full bg-gradient-to-b from-gold-300 to-gold-500 text-stage-950 text-2xl font-display font-extrabold shadow-glow-gold"
    >
      🏆 {position === 0 ? "¡Nuevo récord!" : `¡Entraste al top 5! (puesto ${position + 1})`}
    </motion.p>
  );
}

// Buttons at the end of a game: play again with the same setup, or go back
// to the setup screen.
export default function EndActions({
  onPlayAgain,
  onChangeSetup,
}: {
  onPlayAgain: () => void;
  onChangeSetup: () => void;
  dark?: boolean; // kept for callers; every screen is dark now
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => buttonRef.current?.focus(), []);
  return (
    <motion.div
      className="flex flex-wrap justify-center gap-4"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.4 }}
    >
      <Button ref={buttonRef} variant="gold" size="lg" shine onClick={onPlayAgain}>
        Volver a jugar
      </Button>
      <Button variant="glass" size="lg" onClick={onChangeSetup}>
        Cambiar jugadores
      </Button>
    </motion.div>
  );
}
