"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { ArrowUpIcon, MinusIcon, PlusIcon } from "@heroicons/react/24/solid";
import { generationsOf, reignText } from "./genealogy.mjs";
import type { Person } from "./genealogy.mjs";
import { lifeLine } from "./familyText.mjs";

// The family as an organigram: one person at the top and their descendants
// below, generation by generation, each child under its parents. It shows a
// few generations at a time; a "+" under a person goes further down from
// them, and "Subir" puts their father (or mother) at the top.

const W = 168; // node width
const H = 74; // node height
const GAP_X = 14;
const GAP_Y = 46;

type Node = { person: Person; x: number; y: number; depth: number; children: Node[]; hidden: number };

/** A tidy layout: leaves side by side, each parent centred over its children. */
function layout(people: Map<string, Person>, rootId: string, maxDepth: number) {
  const nodes: Node[] = [];
  let nextX = 0;
  const seen = new Set<string>();
  const place = (id: string, depth: number): Node => {
    seen.add(id);
    const person = people.get(id)!;
    const kids = person.children.filter((c) => !seen.has(c) && people.has(c));
    const node: Node = { person, x: 0, y: depth * (H + GAP_Y), depth, children: [], hidden: 0 };
    nodes.push(node);
    if (depth < maxDepth - 1 && kids.length) {
      node.children = kids.map((c) => place(c, depth + 1));
      node.x = (node.children[0].x + node.children[node.children.length - 1].x) / 2;
    } else {
      node.hidden = kids.length;
      node.x = nextX;
      nextX += W + GAP_X;
    }
    return node;
  };
  place(rootId, 0);
  const width = Math.max(...nodes.map((n) => n.x)) + W;
  const height = Math.max(...nodes.map((n) => n.y)) + H;
  return { nodes, width, height };
}

export default function TreeView({
  people,
  rootId,
  selectedId,
  onSelect,
  onRoot,
}: {
  people: Map<string, Person>;
  rootId: string;
  selectedId: string;
  onSelect: (id: string) => void;
  onRoot: (id: string) => void;
}) {
  const [depth, setDepth] = useState(4);
  const [scale, setScale] = useState(1);
  const box = useRef<HTMLDivElement>(null);
  const root = people.get(rootId)!;
  // The React Compiler memoizes this, so it reruns only when its inputs change.
  const { nodes, width, height } = layout(people, rootId, depth);
  const up = people.get(root.father ?? "") ?? people.get(root.mother ?? "");
  const below = generationsOf(people, rootId).down;

  // A new top person: bring the chosen person into the middle, at the zoom
  // in use (full size at first, readable on a TV; "−" shows more).
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = scale;
    const target = nodes.find((n) => n.person.id === selectedId) ?? nodes[0];
    requestAnimationFrame(() => {
      el.scrollTo({
        top: Math.max(0, (target.y + H / 2) * fit - el.clientHeight / 2),
        left: Math.max(0, (target.x + W / 2) * fit - el.clientWidth / 2),
      });
    });
    // Only when the tree itself changes, not on every zoom.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rootId, depth]);

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="flex flex-wrap items-center gap-2 px-4 md:px-6 py-2">
        {up && (
          <button
            onClick={() => onRoot(up.id)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-white border-2 border-violet-200 font-display font-bold text-violet-700 hover:bg-violet-50"
          >
            <ArrowUpIcon className="w-4 h-4" aria-hidden />
            Subir a {up.name}
          </button>
        )}
        <span className="font-semibold text-ink-soft">
          Descendientes de <b className="text-ink">{root.name}</b>
          {below > 0 ? ` · ${below} ${below === 1 ? "generación" : "generaciones"} en el árbol` : " · no hay hijos en el árbol"}
        </span>
        <label className="ml-auto flex items-center gap-2 font-semibold text-ink-soft">
          Mostrar
          <select
            value={depth}
            onChange={(e) => setDepth(+e.target.value)}
            className="px-2 py-1 rounded-xl bg-white border-2 border-violet-200 font-bold text-ink"
          >
            {[2, 3, 4, 5, 6, 8].map((n) => (
              <option key={n} value={n}>
                {n} generaciones
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-center gap-1 p-1 rounded-2xl bg-white border-2 border-violet-200">
          <button onClick={() => setScale((s) => Math.max(0.25, s / 1.25))} title="Alejar" className="p-1.5 rounded-xl text-violet-600 hover:bg-violet-50">
            <MinusIcon className="w-5 h-5" />
            <span className="sr-only">Alejar</span>
          </button>
          <button onClick={() => setScale((s) => Math.min(1.5, s * 1.25))} title="Acercar" className="p-1.5 rounded-xl text-violet-600 hover:bg-violet-50">
            <PlusIcon className="w-5 h-5" />
            <span className="sr-only">Acercar</span>
          </button>
        </div>
      </div>

      <div ref={box} className="flex-1 min-h-0 overflow-auto border-t-2 border-violet-100 bg-white/60">
        <div style={{ width: width * scale + 24, height: height * scale + 24 }} className="relative">
          <div style={{ width, height, transform: `scale(${scale})`, transformOrigin: "0 0" }} className="absolute left-3 top-3">
            {/* Lines: down from a parent, across, and down to each child. */}
            <svg width={width} height={height} className="absolute inset-0 pointer-events-none">
              {nodes.flatMap((n) =>
                n.children.map((c) => {
                  const x1 = n.x + W / 2;
                  const y1 = n.y + H;
                  const x2 = c.x + W / 2;
                  const y2 = c.y;
                  const mid = y1 + GAP_Y / 2;
                  return <path key={c.person.id} d={`M${x1},${y1} V${mid} H${x2} V${y2}`} className="fill-none stroke-violet-300" strokeWidth={2} />;
                })
              )}
            </svg>
            {nodes.map((n) => {
              const p = n.person;
              const female = p.sex === "f";
              const spouses = p.allSpouses.map((id) => people.get(id)?.name).filter(Boolean);
              return (
                <div key={p.id} style={{ left: n.x, top: n.y, width: W, height: H }} className="absolute">
                  <button
                    onClick={() => onSelect(p.id)}
                    title={p.note}
                    className={`w-full h-full flex flex-col justify-center px-2.5 rounded-2xl border-2 text-left leading-tight hover:brightness-95 ${
                      female ? "bg-pink-50 border-pink-300" : "bg-sky-50 border-sky-300"
                    } ${p.id === selectedId ? "ring-4 ring-violet-400" : ""}`}
                  >
                    <span className="flex items-baseline gap-1">
                      <span className="font-display font-extrabold text-ink truncate">{p.name}</span>
                      <NodeDepth people={people} id={p.id} />
                    </span>
                    <span className="text-[11px] font-semibold text-ink-soft truncate">
                      {p.reign ? `👑 ${reignText(p.reign, p.sex)}` : p.birthYear !== null ? lifeLine(p) : p.note ?? ""}
                    </span>
                    {spouses.length > 0 && <span className="text-[11px] font-semibold text-rose-500 truncate">♥ {spouses.join(", ")}</span>}
                  </button>
                  {n.hidden > 0 && (
                    <button
                      onClick={() => onRoot(p.id)}
                      title={`Ver los descendientes de ${p.name}`}
                      className="absolute left-1/2 -translate-x-1/2 -bottom-4 px-2 rounded-full bg-violet-500 text-white text-xs font-bold shadow-soft hover:bg-violet-600"
                    >
                      +{n.hidden} {n.hidden === 1 ? "hijo" : "hijos"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

// "↑20 ↓52": generations above and below, small, beside the name.
function NodeDepth({ people, id }: { people: Map<string, Person>; id: string }) {
  const { up, down } = generationsOf(people, id);
  const title = `${up} generaciones antes, ${down} después`;
  return (
    <span title={title} className="ml-auto shrink-0 text-[11px] font-bold text-violet-600 whitespace-nowrap">
      <span aria-hidden>
        ↑{up} ↓{down}
      </span>
      <span className="sr-only">{title}</span>
    </span>
  );
}
