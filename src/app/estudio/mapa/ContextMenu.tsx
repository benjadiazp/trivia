"use client";
// The map's context menu: a right click (mouse) or a long press (touch) on
// the map opens it where it was pressed. BibleMap decides what it offers.
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { springPop } from "../../ui/motion";

export type MenuItem = { label: string; icon: ReactNode; onSelect: () => void; href?: undefined } | { label: string; icon: ReactNode; href: string; onSelect?: undefined };

export default function ContextMenu({ x, y, items, onClose, title }: { x: number; y: number; items: MenuItem[]; onClose: () => void; title?: string }) {
  const box = useRef<HTMLDivElement>(null);
  // Kept inside the screen: it opens to the left or upwards near an edge.
  const [at, setAt] = useState({ left: x, top: y });
  useLayoutEffect(() => {
    const el = box.current;
    const root = el?.offsetParent as HTMLElement | null;
    if (!el || !root) return;
    const left = Math.max(8, Math.min(x, root.clientWidth - el.offsetWidth - 8));
    const top = Math.max(8, Math.min(y, root.clientHeight - el.offsetHeight - 8));
    setAt({ left, top });
    // The first choice has the focus, so the keys work in the menu too.
    el.querySelector<HTMLElement>("[role=menuitem]")?.focus({ preventScroll: true });
  }, [x, y]);

  return (
    <motion.div
      ref={box}
      role="menu"
      aria-label={title ?? "Opciones del mapa"}
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.92 }}
      transition={springPop}
      style={{ left: at.left, top: at.top, transformOrigin: "top left" }}
      className="absolute z-40 min-w-56 p-1 rounded-2xl bg-white/95 backdrop-blur-md border border-violet-100 shadow-card"
      onContextMenu={(e) => e.preventDefault()}
      data-map-menu
    >
      {title && <p className="px-3 pt-1.5 pb-1 text-xs font-bold uppercase tracking-wider text-ink-soft truncate max-w-64">{title}</p>}
      {items.map((item) => {
        const cls = "w-full min-h-11 flex items-center gap-3 px-3 rounded-xl font-semibold text-ink text-left hover:bg-violet-50 focus:bg-violet-50 outline-none";
        const inner = (
          <>
            <span className="w-5 h-5 shrink-0 text-violet-600">{item.icon}</span>
            {item.label}
          </>
        );
        const select = item.onSelect;
        return item.href !== undefined ? (
          <Link key={item.label} role="menuitem" href={item.href} className={cls} onClick={onClose}>
            {inner}
          </Link>
        ) : (
          <button
            key={item.label}
            role="menuitem"
            className={cls}
            onClick={() => {
              onClose();
              select?.();
            }}
          >
            {inner}
          </button>
        );
      })}
    </motion.div>
  );
}
