"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { HomeIcon } from "@heroicons/react/24/solid";

const games = [
  { href: "/trivia", label: "Trivia" },
  { href: "/rosco", label: "Rosco" },
];

// Small bar in the top-left corner to jump between games or back to the menu.
export default function GameNav() {
  const pathname = usePathname();
  if (pathname === "/") return null; // the menu itself already lists the games

  return (
    <nav className="fixed top-4 left-4 z-50 flex gap-1 p-1 rounded-full bg-white/80 shadow backdrop-blur-sm">
      <Link
        href="/"
        className="h-9 w-9 p-2 rounded-full text-violet-700 hover:bg-violet-100"
        title="Menú"
      >
        <span className="sr-only">Menú</span>
        <HomeIcon />
      </Link>
      {games.map((game) => (
        <Link
          key={game.href}
          href={game.href}
          className={`px-4 py-1.5 rounded-full font-semibold ${
            pathname === game.href
              ? "bg-violet-600 text-white"
              : "text-violet-700 hover:bg-violet-100"
          }`}
          aria-current={pathname === game.href ? "page" : undefined}
        >
          {game.label}
        </Link>
      ))}
    </nav>
  );
}
