"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { HomeIcon } from "@heroicons/react/24/solid";
import { leaveGame } from "./checkpointStore";
import { springPop } from "./ui/motion";

const games = [
  { href: "/trivia", label: "Trivia" },
  { href: "/rosco", label: "Rosco" },
  { href: "/quien-soy", label: "¿Quién soy?" },
  { href: "/estudio/genealogia", label: "Estudio" },
];

// Small bar in the top-left corner to jump between games or back to the menu.
export default function GameNav() {
  const pathname = usePathname();
  if (pathname === "/") return null; // the menu itself already lists the games
  // The map fills the screen and has its own slim bar, with the way home.
  if (pathname === "/estudio/mapa") return null;

  return (
    <motion.nav
      initial={{ opacity: 0, y: -16 }}
      animate={{ opacity: 1, y: 0 }}
      className="fixed top-4 left-4 z-50 flex gap-1 p-1 rounded-full bg-white border-2 border-violet-100 shadow-soft"
    >
      <Link
        href="/"
        onNavigate={leaveGame}
        className="h-9 w-9 p-2 rounded-full text-violet-500 hover:bg-violet-50 transition-colors"
        title="Menú"
      >
        <span className="sr-only">Menú</span>
        <HomeIcon />
      </Link>
      {games.map((game) => {
        const active = pathname === game.href || (game.href.startsWith("/estudio") && pathname.startsWith("/estudio"));
        return (
          <Link
            key={game.href}
            href={game.href}
            // The page already on screen: the game goes on.
            onNavigate={pathname === game.href ? undefined : leaveGame}
            className={`relative px-4 py-1.5 rounded-full font-display font-bold transition-colors ${
              active ? "text-white" : "text-violet-600 hover:bg-violet-50"
            }`}
            aria-current={active ? "page" : undefined}
          >
            {active && (
              <motion.span
                layoutId="nav-active"
                transition={springPop}
                className="absolute inset-0 rounded-full bg-violet-500"
              />
            )}
            <span className="relative">{game.label}</span>
          </Link>
        );
      })}
    </motion.nav>
  );
}
