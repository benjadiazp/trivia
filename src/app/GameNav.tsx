"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { HomeIcon } from "@heroicons/react/24/solid";
import { springPop } from "./ui/motion";

const games = [
  { href: "/trivia", label: "Trivia" },
  { href: "/rosco", label: "Rosco" },
];

// Small bar in the top-left corner to jump between games or back to the menu.
export default function GameNav() {
  const pathname = usePathname();
  if (pathname === "/") return null; // the menu itself already lists the games

  return (
    <motion.nav
      initial={{ opacity: 0, y: -16 }}
      animate={{ opacity: 1, y: 0 }}
      className="fixed top-4 left-4 z-50 flex gap-1 p-1 rounded-full glass"
    >
      <Link
        href="/"
        className="h-9 w-9 p-2 rounded-full text-white/80 hover:text-white hover:bg-white/10 transition-colors"
        title="Menú"
      >
        <span className="sr-only">Menú</span>
        <HomeIcon />
      </Link>
      {games.map((game) => {
        const active = pathname === game.href;
        return (
          <Link
            key={game.href}
            href={game.href}
            className={`relative px-4 py-1.5 rounded-full font-display font-bold transition-colors ${
              active ? "text-stage-950" : "text-white/80 hover:text-white"
            }`}
            aria-current={active ? "page" : undefined}
          >
            {active && (
              <motion.span
                layoutId="nav-active"
                transition={springPop}
                className="absolute inset-0 rounded-full bg-gold-400 shadow-glow-gold"
              />
            )}
            <span className="relative">{game.label}</span>
          </Link>
        );
      })}
    </motion.nav>
  );
}
