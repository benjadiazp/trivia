"use client";

import { useEffect } from "react";
import { motion, useSpring, useTransform } from "motion/react";

// A number that counts up (or down) to its new value, e.g. a score.
export default function AnimatedNumber({
  value,
  format = (n) => Math.round(n).toLocaleString("es"),
  className,
}: {
  value: number;
  format?: (n: number) => string;
  className?: string;
}) {
  const spring = useSpring(value, { stiffness: 90, damping: 20 });
  const text = useTransform(spring, format);
  useEffect(() => spring.set(value), [spring, value]);
  return <motion.span className={`tabular-nums ${className ?? ""}`}>{text}</motion.span>;
}
