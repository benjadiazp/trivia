"use client";

import { forwardRef } from "react";
import { HTMLMotionProps, motion } from "motion/react";
import { springPop } from "./motion";

type Variant = "primary" | "sun" | "white" | "green" | "red" | "amber";
type Size = "sm" | "md" | "lg" | "xl";

// Each variant: colors, and the darker "edge" under the button that makes it
// look chunky and pressable.
const VARIANTS: Record<Variant, { className: string; edge: string }> = {
  primary: { className: "bg-violet-500 text-white", edge: "#6d28d9" },
  sun: { className: "bg-amber-300 text-amber-950", edge: "#d97706" },
  white: { className: "bg-white text-violet-700 border-2 border-violet-200", edge: "#ddd6fe" },
  green: { className: "bg-emerald-500 text-white", edge: "#047857" },
  red: { className: "bg-rose-500 text-white", edge: "#be123c" },
  amber: { className: "bg-amber-400 text-amber-950", edge: "#b45309" },
};

const SIZES: Record<Size, { className: string; depth: number }> = {
  sm: { className: "px-4 py-2 text-base rounded-xl", depth: 4 },
  md: { className: "px-6 py-3 text-xl rounded-2xl", depth: 5 },
  lg: { className: "px-8 py-4 text-2xl rounded-2xl", depth: 6 },
  xl: { className: "px-12 py-5 text-3xl rounded-3xl", depth: 7 },
};

export type ButtonProps = Omit<HTMLMotionProps<"button">, "ref"> & {
  variant?: Variant;
  size?: Size;
};

// Chunky button that bounces up on hover and presses down when tapped.
const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "white", size = "md", className = "", children, disabled, style, ...rest },
  ref
) {
  const { className: colors, edge } = VARIANTS[variant];
  const { className: sizing, depth } = SIZES[size];
  return (
    <motion.button
      ref={ref}
      disabled={disabled}
      style={{ boxShadow: `0 ${depth}px 0 ${edge}`, ...style }}
      whileHover={disabled ? undefined : { y: -2, scale: 1.03 }}
      whileTap={disabled ? undefined : { y: depth - 1, boxShadow: `0 1px 0 ${edge}` }}
      transition={springPop}
      className={`font-display font-extrabold tracking-wide disabled:cursor-default disabled:opacity-40 ${colors} ${sizing} ${className}`}
      {...rest}
    >
      {children as React.ReactNode}
    </motion.button>
  );
});

export default Button;
