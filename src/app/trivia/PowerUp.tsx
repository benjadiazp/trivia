"use client";

import { motion } from "motion/react";
import { springPop } from "../ui/motion";

// A lifeline button (Pista, Llamada, Público, 50/50): a small white tile
// that wiggles on hover and fades out once used.
export default function PowerUp({
  children,
  onPowerUp,
  disabled = false,
}: {
  children: React.ReactNode;
  onPowerUp: () => void;
  disabled?: boolean;
}) {
  return (
    <motion.button
      whileHover={disabled ? undefined : { y: -3, rotate: -3 }}
      whileTap={disabled ? undefined : { y: 3, boxShadow: "0 1px 0 #ddd6fe" }}
      transition={springPop}
      style={{ boxShadow: disabled ? "none" : "0 5px 0 #ddd6fe" }}
      className="flex flex-col items-center justify-center gap-1 p-3 min-w-[6.5rem] rounded-2xl bg-white border-2 border-violet-100 font-display font-bold text-lg text-violet-600 disabled:opacity-35 disabled:grayscale disabled:cursor-default"
      disabled={disabled}
      onClick={() => onPowerUp()}
    >
      {children}
    </motion.button>
  );
}
