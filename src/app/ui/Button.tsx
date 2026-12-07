"use client";

import { forwardRef } from "react";
import { HTMLMotionProps, motion } from "motion/react";
import { springPop } from "./motion";

type Variant = "gold" | "glass" | "green" | "red" | "amber";
type Size = "sm" | "md" | "lg" | "xl";

const VARIANTS: Record<Variant, string> = {
  gold: "bg-gradient-to-b from-gold-300 to-gold-500 text-stage-950 shadow-glow-gold",
  glass: "glass text-white hover:bg-white/[0.12]",
  green: "bg-gradient-to-b from-emerald-400 to-green-600 text-white shadow-glow-green",
  red: "bg-gradient-to-b from-rose-500 to-red-600 text-white shadow-glow-red",
  amber: "bg-gradient-to-b from-amber-300 to-amber-500 text-amber-950 shadow-[0_0_28px_rgba(251,191,36,0.45)]",
};

const SIZES: Record<Size, string> = {
  sm: "px-4 py-2 text-base rounded-xl",
  md: "px-6 py-3 text-xl rounded-2xl",
  lg: "px-8 py-4 text-2xl rounded-2xl",
  xl: "px-12 py-5 text-3xl rounded-3xl",
};

export type ButtonProps = Omit<HTMLMotionProps<"button">, "ref"> & {
  variant?: Variant;
  size?: Size;
  // A light sweep across the button, to draw the eye to the main action.
  shine?: boolean;
};

// Game-show button: lifts on hover, squishes when pressed.
const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "glass", size = "md", shine = false, className = "", children, disabled, ...rest },
  ref
) {
  return (
    <motion.button
      ref={ref}
      disabled={disabled}
      whileHover={disabled ? undefined : { scale: 1.04, y: -2 }}
      whileTap={disabled ? undefined : { scale: 0.94 }}
      transition={springPop}
      className={`relative overflow-hidden font-display font-extrabold tracking-wide disabled:cursor-default disabled:opacity-40 ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      {...rest}
    >
      {shine && !disabled && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/50 to-transparent animate-shine"
        />
      )}
      <span className="relative">{children as React.ReactNode}</span>
    </motion.button>
  );
});

export default Button;
