"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { ArrowsPointingOutIcon, MagnifyingGlassMinusIcon, MagnifyingGlassPlusIcon, UserIcon } from "@heroicons/react/24/solid";
import { generationsOf, reignText } from "./genealogy.mjs";
import type { Person } from "./genealogy.mjs";
import { lifeLine } from "./familyText.mjs";

// The whole family as an organigram: the oldest ancestor at the top and every
// generation below, each child under its parent. It moves like a map: drag
// to move, wheel or pinch to zoom.

const W = 176; // node width
const H = 78; // node height
const GAP_X = 12; // between neighbouring nodes
const GAP_Y = 52; // between generations
const MIN_K = 0.04;
const MAX_K = 2;

type Node = { person: Person; depth: number; kids: Node[]; rel: number; x: number; y: number };

/**
 * Lays out every descendant of the root. A child hangs under its father when
 * he is in the tree, else under its mother, so no one appears twice.
 * Subtrees are packed as close as their shapes allow (each generation keeps
 * its own left and right edge), which keeps a 72-generation tree compact.
 */
function layout(people: Map<string, Person>, rootId: string) {
  const inTree = new Set([rootId]);
  for (const id of inTree) for (const c of people.get(id)?.children ?? []) inTree.add(c);
  const hangsFrom = (c: Person) => (c.father && inTree.has(c.father) ? c.father : c.mother);

  const all: Node[] = [];
  const build = (id: string, depth: number): Node => {
    const person = people.get(id)!;
    const node: Node = { person, depth, kids: [], rel: 0, x: 0, y: depth * (H + GAP_Y) };
    all.push(node);
    node.kids = person.children
      .map((c) => people.get(c)!)
      .filter((c) => c && c.id !== rootId && hangsFrom(c) === id)
      .map((c) => build(c.id, depth + 1));
    return node;
  };
  const root = build(rootId, 0);

  // Returns the left and right edge of the subtree at each depth, relative
  // to the node's centre.
  const pack = (n: Node): { l: number[]; r: number[] } => {
    if (!n.kids.length) return { l: [-W / 2], r: [W / 2] };
    const shapes = n.kids.map(pack);
    const pos = [0];
    const l = [...shapes[0].l];
    const r = [...shapes[0].r];
    for (let i = 1; i < shapes.length; i++) {
      const s = shapes[i];
      let p = -Infinity;
      for (let d = 0; d < Math.min(r.length, s.l.length); d++) p = Math.max(p, r[d] - s.l[d] + GAP_X);
      pos.push(p);
      for (let d = 0; d < s.l.length; d++) {
        if (d < r.length) r[d] = s.r[d] + p;
        else {
          l.push(s.l[d] + p);
          r.push(s.r[d] + p);
        }
      }
    }
    const mid = (pos[0] + pos[pos.length - 1]) / 2;
    n.kids.forEach((k, i) => (k.rel = pos[i] - mid));
    return { l: [-W / 2, ...l.map((v) => v - mid)], r: [W / 2, ...r.map((v) => v - mid)] };
  };
  pack(root);
  const place = (n: Node, x: number) => {
    n.x = x;
    n.kids.forEach((k) => place(k, x + k.rel));
  };
  place(root, 0);
  const minX = Math.min(...all.map((n) => n.x)) - W / 2;
  for (const n of all) n.x -= minX; // n.x is now the node's centre from the left edge
  const width = Math.max(...all.map((n) => n.x)) + W / 2;
  const height = Math.max(...all.map((n) => n.y)) + H;

  // The connecting lines, as one path: down from the parent, across, down to
  // each child.
  let lines = "";
  for (const n of all) {
    if (!n.kids.length) continue;
    const bus = n.y + H + GAP_Y / 2;
    const xs = n.kids.map((k) => k.x);
    lines += `M${n.x},${n.y + H}V${bus}M${Math.min(...xs, n.x)},${bus}H${Math.max(...xs, n.x)}`;
    for (const k of n.kids) lines += `M${k.x},${bus}V${k.y}`;
  }
  const parentOf = new Map<string, Node>();
  for (const n of all) for (const k of n.kids) parentOf.set(k.person.id, n);
  return { all, width, height, lines, parentOf, depth: Math.max(...all.map((n) => n.depth)) + 1 };
}

export default function TreeView({
  people,
  rootId,
  selectedId,
  onSelect,
}: {
  people: Map<string, Person>;
  rootId: string;
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const view = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  // The pan and zoom live in a ref and go straight to the DOM: redrawing
  // hundreds of cards on every frame of a drag would stutter.
  const t = useRef({ x: 0, y: 0, k: 1 });
  const clickedHere = useRef<string | null>(null);

  const { all, width, height, lines, parentOf, depth } = layout(people, rootId);
  const byId = new Map(all.map((n) => [n.person.id, n]));
  const root = people.get(rootId)!;

  // The line from the top down to the chosen person, drawn in gold.
  let path = "";
  const onPath = new Set<string>();
  for (let n = byId.get(selectedId); n; n = parentOf.get(n.person.id)) {
    onPath.add(n.person.id);
    const up = parentOf.get(n.person.id);
    if (up) path += `M${up.x},${up.y + H}V${up.y + H + GAP_Y / 2}H${n.x}V${n.y}`;
  }

  const apply = () => {
    const { x, y, k } = t.current;
    if (world.current) world.current.style.transform = `translate(${x}px, ${y}px) scale(${k})`;
  };
  const zoomAt = (factor: number, cx?: number, cy?: number) => {
    const el = view.current;
    if (!el) return;
    const { x, y, k } = t.current;
    const nk = Math.min(MAX_K, Math.max(MIN_K, k * factor));
    const px = cx ?? el.clientWidth / 2;
    const py = cy ?? el.clientHeight / 2;
    t.current = { k: nk, x: px - ((px - x) * nk) / k, y: py - ((py - y) * nk) / k };
    apply();
  };
  const fitAll = () => {
    const el = view.current;
    if (!el) return;
    const k = Math.max(MIN_K, Math.min(1, (el.clientWidth - 32) / width, (el.clientHeight - 32) / height));
    t.current = { k, x: (el.clientWidth - width * k) / 2, y: 16 };
    apply();
  };
  const centreOn = (id: string, k = Math.max(t.current.k, 0.8)) => {
    const el = view.current;
    const n = byId.get(id);
    if (!el || !n) return;
    t.current = { k, x: el.clientWidth / 2 - n.x * k, y: el.clientHeight / 3 - (n.y + H / 2) * k };
    apply();
  };
  const centreRef = useRef(centreOn);
  const zoomRef = useRef(zoomAt);
  useLayoutEffect(() => {
    centreRef.current = centreOn;
    zoomRef.current = zoomAt;
  });

  // A person chosen outside the tree (search, the other views) is brought
  // into view; one clicked in the tree stays where it is.
  useLayoutEffect(() => {
    if (clickedHere.current === selectedId) return;
    centreRef.current(selectedId, Math.max(t.current.k, 0.8));
  }, [rootId, selectedId]);

  // Drag to move, wheel or pinch to zoom.
  useEffect(() => {
    const el = view.current;
    if (!el) return;
    const pointers = new Map<number, { x: number; y: number }>();
    let moved = 0;
    let pinch = 0;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      zoomRef.current(Math.exp(-e.deltaY / (e.ctrlKey ? 100 : 400)), e.clientX - rect.left, e.clientY - rect.top);
    };
    const onDown = (e: PointerEvent) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved = 0;
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = Math.hypot(a.x - b.x, a.y - b.y);
      }
    };
    const onMove = (e: PointerEvent) => {
      const last = pointers.get(e.pointerId);
      if (!last) return;
      const dx = e.clientX - last.x;
      const dy = e.clientY - last.y;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const rect = el.getBoundingClientRect();
        if (pinch) zoomRef.current(d / pinch, (a.x + b.x) / 2 - rect.left, (a.y + b.y) / 2 - rect.top);
        pinch = d;
        moved = 99;
        return;
      }
      moved += Math.abs(dx) + Math.abs(dy);
      // Only a real drag takes the pointer, so a plain click still reaches the card.
      if (moved > 4 && !el.hasPointerCapture(e.pointerId)) el.setPointerCapture(e.pointerId);
      t.current.x += dx;
      t.current.y += dy;
      const w = world.current;
      if (w) w.style.transform = `translate(${t.current.x}px, ${t.current.y}px) scale(${t.current.k})`;
    };
    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = 0;
    };
    // A drag that ends over a card isn't a click on it.
    const onClick = (e: MouseEvent) => {
      if (moved > 4) {
        e.stopPropagation();
        e.preventDefault();
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    el.addEventListener("click", onClick, true);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("click", onClick, true);
    };
  }, []);

  const button = "flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-display font-bold text-violet-700 hover:bg-violet-50";
  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="flex flex-wrap items-center gap-2 px-4 md:px-6 py-2">
        <span className="font-semibold text-ink-soft mr-auto">
          Familia de <b className="text-ink">{root.name}</b> · {all.length.toLocaleString("es")} personas en {depth}{" "}
          {depth === 1 ? "generación" : "generaciones"}
          <span className="hidden xl:inline"> · arrastra para moverte, rueda o pellizca para acercar</span>
        </span>
        <div className="flex items-center gap-0.5 p-1 rounded-2xl bg-white border-2 border-violet-200">
          <button onClick={() => zoomAt(1 / 1.4)} title="Alejar" className={button}>
            <MagnifyingGlassMinusIcon className="w-5 h-5" />
            <span className="sr-only">Alejar</span>
          </button>
          <button onClick={() => zoomAt(1.4)} title="Acercar" className={button}>
            <MagnifyingGlassPlusIcon className="w-5 h-5" />
            <span className="sr-only">Acercar</span>
          </button>
          <button onClick={fitAll} className={button}>
            <ArrowsPointingOutIcon className="w-5 h-5" aria-hidden />
            Ver todo
          </button>
          <button onClick={() => centreOn(selectedId, 1)} className={button} title="Volver a la persona elegida">
            <UserIcon className="w-5 h-5" aria-hidden />
            <span className="max-w-32 truncate">{people.get(selectedId)?.name}</span>
          </button>
        </div>
      </div>

      <div
        ref={view}
        className="relative flex-1 min-h-[60vh] lg:min-h-0 overflow-hidden border-t-2 border-violet-100 bg-white/60 cursor-grab active:cursor-grabbing select-none touch-none"
      >
        <div ref={world} style={{ width, height, transformOrigin: "0 0" }} className="absolute left-0 top-0 will-change-transform">
          <svg width={width} height={height} className="absolute inset-0 pointer-events-none overflow-visible">
            <path d={lines} className="fill-none stroke-violet-300" strokeWidth={2} />
            <path d={path} className="fill-none stroke-amber-500" strokeWidth={5} strokeLinejoin="round" />
          </svg>
          {all.map((n) => {
            const p = n.person;
            const female = p.sex === "f";
            const spouses = p.allSpouses.map((id) => people.get(id)?.name).filter(Boolean);
            const { up, down } = generationsOf(people, p.id);
            return (
              <button
                key={p.id}
                onClick={() => {
                  clickedHere.current = p.id;
                  onSelect(p.id);
                }}
                title={p.note}
                style={{ left: n.x - W / 2, top: n.y, width: W, height: H }}
                className={`absolute flex flex-col justify-center px-2.5 rounded-2xl border-2 text-left leading-tight overflow-hidden hover:brightness-95 ${
                  female ? "bg-pink-50 border-pink-300" : "bg-sky-50 border-sky-300"
                } ${p.id === selectedId ? "ring-4 ring-violet-500" : onPath.has(p.id) ? "ring-4 ring-amber-400" : ""}`}
              >
                <span className="flex items-baseline gap-1 min-w-0">
                  <span className="font-display font-extrabold text-ink truncate">{p.name}</span>
                  <span className="ml-auto shrink-0 text-[11px] font-bold text-violet-600 whitespace-nowrap" aria-label={`${up} generaciones antes, ${down} después`}>
                    ↑{up} ↓{down}
                  </span>
                </span>
                <span className="text-[11px] font-semibold text-ink-soft truncate">
                  {p.reign ? `👑 ${reignText(p.reign, p.sex)}` : p.birthYear !== null ? lifeLine(p) : p.note ?? ""}
                </span>
                {spouses.length > 0 && <span className="text-[11px] font-semibold text-rose-500 truncate">♥ {spouses.join(", ")}</span>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
