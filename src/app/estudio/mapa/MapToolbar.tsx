"use client";
// The map's own controls on the right edge: a few buttons, each opening a
// small popover beside it. On a wide screen they lie in a row along the top,
// so a place's card under them has the height to be read without scrolling,
// and the popover opens under the row. One is open at a time; a tap elsewhere or Esc
// (BibleMap's key handler) closes it. On a phone the popover becomes a
// sheet at the bottom of the screen.
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { XMarkIcon } from "@heroicons/react/24/solid";
import { springPop } from "../../ui/motion";
import { glass, iconButton, panel } from "./mapUi";

export type Tool = { id: string; label: string; icon: ReactNode; content: () => ReactNode; active?: boolean };

export default function MapToolbar({ tools, open, setOpen }: { tools: Tool[]; open: string | null; setOpen: (id: string | null) => void }) {
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const wrapper = useRef<HTMLDivElement>(null);
  // The popover lines up with its button; a tall one moves up so it ends
  // above the timeline, and scrolls only when the screen is too short.
  const [place, setPlace] = useState({ top: 0, max: 0 });
  useLayoutEffect(() => {
    const b = open ? buttons.current.get(open) : null;
    const w = wrapper.current;
    // The open one (the one closing may still be fading out beside it).
    const p = w?.querySelector<HTMLElement>(`[data-pop="${open}"]`);
    if (!b || !w || !p) return;
    const timeline = w.ownerDocument.querySelector("[data-map-timeline] > div")?.getBoundingClientRect().top;
    const limit = (timeline ?? window.innerHeight) - 12 - w.getBoundingClientRect().top;
    const across = w.offsetWidth > w.offsetHeight;
    const top = across ? w.offsetHeight + 8 : Math.max(0, Math.min(b.offsetTop, limit - p.scrollHeight));
    setPlace({ top, max: limit - top });
  }, [open]);
  const tool = tools.find((t) => t.id === open);

  return (
    <div ref={wrapper} className="relative pointer-events-auto shrink-0" data-map-toolbar>
      <div data-map-cover role="toolbar" aria-orientation="vertical" aria-label="Controles del mapa" className={`flex flex-col min-[1400px]:flex-row gap-1 p-1 rounded-2xl ${glass}`}>
        {tools.map((t) => (
          <button
            key={t.id}
            ref={(el) => {
              if (el) buttons.current.set(t.id, el);
              else buttons.current.delete(t.id);
            }}
            onClick={() => setOpen(open === t.id ? null : t.id)}
            className={`${iconButton} ${open === t.id ? "bg-violet-600 text-white hover:bg-violet-600" : t.active ? "bg-violet-100" : ""}`}
            title={t.label}
            aria-label={t.label}
            aria-expanded={open === t.id}
            aria-haspopup="dialog"
          >
            {t.icon}
          </button>
        ))}
      </div>
      <AnimatePresence>
        {tool && (
          <motion.div
            key={tool.id}
            data-pop={tool.id}
            data-map-cover
            role="dialog"
            aria-label={tool.label}
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 12 }}
            transition={springPop}
            style={{ "--top": `${place.top}px`, "--max": place.max ? `${place.max}px` : "70dvh" } as React.CSSProperties}
            className={`${panel} absolute right-[calc(100%+0.5rem)] min-[1400px]:right-0 top-[var(--top)] w-[21rem] max-h-[var(--max)] overflow-y-auto overscroll-contain
              max-[639px]:fixed max-[639px]:inset-x-2 max-[639px]:top-auto max-[639px]:bottom-2 max-[639px]:w-auto max-[639px]:max-h-[70dvh] max-[639px]:z-30`}
          >
            <div className="flex items-center justify-between -mb-1">
              <p className="font-display font-bold text-base text-ink">{tool.label}</p>
              <button onClick={() => setOpen(null)} className="grid place-items-center w-11 h-11 -mr-2 -my-2 rounded-full text-violet-500 hover:bg-violet-50" title="Cerrar (Esc)" aria-label="Cerrar">
                <XMarkIcon className="w-5 h-5" />
              </button>
            </div>
            {tool.content()}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
