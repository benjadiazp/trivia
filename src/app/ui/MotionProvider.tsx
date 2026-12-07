"use client";

import { MotionConfig } from "motion/react";

// Honors the system "reduce motion" setting for every animation.
export default function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
