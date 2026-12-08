"use client";

import { AnimatePresence, motion } from "motion/react";
import { ArrowUturnLeftIcon } from "@heroicons/react/24/solid";
import { springPop } from "../../ui/motion";
import { lifeLine, roleWord } from "./familyText.mjs";
import type { Person } from "./genealogy.mjs";

// One person and the family around them: parents above, the person with
// their spouses beside them, and the children below, grouped by the other
// parent. Every card says what it is (padre, esposa, hija…), so a spouse is
// never mistaken for a child. Works the same with 80 people or 3,000.

type Props = {
  people: Map<string, Person>;
  center: Person;
  history: string[];
  onOpen: (id: string) => void;
  onBack: () => void;
};

export default function FamilyView({ people, center, history, onOpen, onBack }: Props) {
  const get = (id: string | undefined) => (id ? people.get(id) ?? null : null);
  const father = get(center.father);
  const mother = get(center.mother);
  const parentsOf = (p: Person) => [p.father, p.mother].filter((x): x is string => !!x);

  // Brothers and sisters: anyone who shares a parent. Half when only one
  // parent is shared and the other is known to differ.
  const siblings = [...people.values()]
    .filter((q) => q.id !== center.id && parentsOf(q).some((id) => parentsOf(center).includes(id)))
    .sort((a, b) => (a.birthYear ?? 0) - (b.birthYear ?? 0))
    .map((q) => {
      const sameFather = !!q.father && q.father === center.father;
      const sameMother = !!q.mother && q.mother === center.mother;
      const half =
        center.halfSiblings?.includes(q.id) ||
        q.halfSiblings?.includes(center.id) ||
        (sameFather && !!q.mother && !!center.mother && q.mother !== center.mother) ||
        (sameMother && !!q.father && !!center.father && q.father !== center.father);
      return { person: q, half };
    });

  // Children grouped by the other parent, in the order of the spouses.
  const other = (child: Person) => (child.father === center.id ? child.mother : child.father);
  const children = center.children.map((id) => people.get(id)!).filter(Boolean);
  const partners = [...center.allSpouses];
  for (const c of children) {
    const o = other(c);
    if (o && !partners.includes(o)) partners.push(o);
  }
  const groups = [
    ...partners.map((id) => ({ with: get(id), kids: children.filter((c) => other(c) === id) })),
    { with: null, kids: children.filter((c) => !other(c) || !people.has(other(c)!)) },
  ].filter((g) => g.kids.length > 0);

  // Grandparents, as a line under each parent card.
  const parentLine = (p: Person) => {
    const gp = [get(p.father), get(p.mother)].filter((x): x is Person => !!x);
    return gp.length ? `${roleWord(p, "child")} de ${gp.map((x) => x.name).join(" y ")}` : undefined;
  };

  const back = history.length ? people.get(history[history.length - 1]) : null;

  return (
    <div className="flex flex-col items-center gap-3 md:gap-4 px-3 md:px-6 py-4 min-w-fit">
      {back && (
        <button
          onClick={onBack}
          className="self-start flex items-center gap-2 px-3 py-1.5 rounded-2xl text-violet-700 font-display font-bold hover:bg-violet-50"
        >
          <ArrowUturnLeftIcon className="w-5 h-5" aria-hidden />
          Volver a {back.name}
        </button>
      )}

      {/* Parents */}
      <Tier label="Padres">
        {father || mother ? (
          <div className="flex flex-wrap items-stretch justify-center gap-2">
            {father && <Card person={father} role={roleWord(father, "parent")} sub={parentLine(father)} onOpen={onOpen} />}
            {father && mother && <Joint />}
            {mother && <Card person={mother} role={roleWord(mother, "parent")} sub={parentLine(mother)} onOpen={onOpen} />}
          </div>
        ) : (
          <Empty>
            {center.id === "adan"
              ? "La Biblia no nombra a sus padres: Jehová lo creó."
              : center.auto
                ? "Sus padres no están en el árbol."
                : "La Biblia no nombra a sus padres."}
          </Empty>
        )}
      </Tier>

      <Down />

      {/* The person, with spouses beside them */}
      <div className="flex flex-wrap items-stretch justify-center gap-2">
        <AnimatePresence mode="popLayout">
          <motion.div key={center.id} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={springPop}>
            <Card person={center} big />
          </motion.div>
        </AnimatePresence>
        {center.allSpouses.length > 0 && (
          <div className="flex items-center gap-2">
            <Joint />
            {/* All spouses in one box, joined to the person, not to each other */}
            <Tier
              label={
                center.allSpouses.length > 1
                  ? center.sex === "f" ? "Esposos" : "Esposas"
                  : roleWord(people.get(center.allSpouses[0])!, "spouse")
              }
              tone={center.sex === "f" ? "sky" : "pink"}
            >
              <div className="flex flex-wrap justify-center gap-2 max-w-2xl">
                {center.allSpouses.map((id) => {
                  const s = people.get(id)!;
                  return <Card key={id} person={s} sub={parentLine(s)} onOpen={onOpen} />;
                })}
              </div>
            </Tier>
          </div>
        )}
      </div>

      {siblings.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-2 max-w-4xl">
          <span className="font-display font-bold text-ink-soft">Hermanos:</span>
          {siblings.map(({ person: q, half }) => (
            <button
              key={q.id}
              onClick={() => onOpen(q.id)}
              className={`px-3 py-1 rounded-full border-2 font-bold hover:brightness-95 ${
                q.sex === "f" ? "bg-pink-50 border-pink-200 text-pink-800" : "bg-sky-50 border-sky-200 text-sky-800"
              }`}
            >
              {q.name}
              {half && <span className="font-semibold opacity-70"> · medio {q.sex === "f" ? "hermana" : "hermano"}</span>}
            </button>
          ))}
        </div>
      )}

      {groups.length > 0 && <Down />}

      {/* Children, grouped by the other parent */}
      {groups.length > 0 && (
        <div className="flex flex-wrap items-start justify-center gap-3 md:gap-4">
          {groups.map((g) => (
            <Tier
              key={g.with?.id ?? "unknown"}
              label={
                g.with
                  ? `Hijos con ${g.with.name}`
                  : groups.length > 1
                    ? `Hijos (no se indica ${center.sex === "f" ? "el padre" : "la madre"})`
                    : "Hijos"
              }
              tone={g.with?.sex === "f" ? "pink" : g.with ? "sky" : "violet"}
            >
              <div className="flex flex-wrap justify-center gap-2 max-w-3xl">
                {g.kids.map((c) => (
                  <Card key={c.id} person={c} role={roleWord(c, "child")} onOpen={onOpen} small={children.length > 6} />
                ))}
              </div>
            </Tier>
          ))}
        </div>
      )}
      {groups.length === 0 && <Empty>{center.auto ? "Sus hijos no están en el árbol." : "La Biblia no nombra a sus hijos."}</Empty>}
    </div>
  );
}

function Tier({ label, tone = "violet", children }: { label: string; tone?: "violet" | "pink" | "sky"; children: React.ReactNode }) {
  const ring = { violet: "border-violet-200 bg-white/70", pink: "border-pink-200 bg-pink-50/50", sky: "border-sky-200 bg-sky-50/50" }[tone];
  const text = { violet: "text-violet-600", pink: "text-pink-700", sky: "text-sky-700" }[tone];
  return (
    <section className={`rounded-3xl border-2 border-dashed px-3 pb-3 pt-1.5 ${ring}`}>
      <h3 className={`font-display font-bold text-sm uppercase tracking-wide mb-1.5 text-center ${text}`}>{label}</h3>
      {children}
    </section>
  );
}

function Card({
  person: p,
  role,
  sub,
  big,
  small,
  onOpen,
}: {
  person: Person;
  role?: string;
  sub?: string;
  big?: boolean;
  small?: boolean;
  onOpen?: (id: string) => void;
}) {
  const female = p.sex === "f";
  const look = female ? "bg-pink-50 border-pink-300" : "bg-sky-50 border-sky-300";
  const body = (
    <>
      {role && (
        <span className={`self-start px-2 rounded-full text-xs font-bold uppercase tracking-wide ${female ? "bg-pink-200 text-pink-900" : "bg-sky-200 text-sky-900"}`}>
          {role}
        </span>
      )}
      <span className={`font-display font-extrabold text-ink leading-tight ${big ? "text-3xl md:text-4xl" : small ? "text-lg" : "text-xl md:text-2xl"}`}>
        {p.name}
      </span>
      {p.note && <span className="text-sm font-semibold text-ink-soft leading-tight">{p.note}</span>}
      {/* Most people have no dates: say so only on the main card. */}
      {(big || p.birthYear !== null) && <span className={`font-semibold text-ink-soft ${big ? "text-lg" : "text-sm"}`}>{lifeLine(p)}</span>}
      {sub && <span className="text-xs font-semibold text-ink-soft/80 leading-tight">{sub}</span>}
    </>
  );
  const cls = `flex flex-col gap-0.5 text-left rounded-2xl border-2 ${look} ${
    big ? "px-6 py-4 min-w-56 ring-4 ring-violet-300 shadow-soft" : small ? "px-3 py-1.5 min-w-28" : "px-4 py-2.5 min-w-36"
  }`;
  return onOpen ? (
    <button onClick={() => onOpen(p.id)} className={`${cls} hover:brightness-95 hover:-translate-y-0.5 transition-transform`}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

// The sign between a couple.
const Joint = () => (
  <span aria-hidden className="self-center text-2xl text-rose-400 select-none">
    ♥
  </span>
);
const Down = () => (
  <span aria-hidden className="w-0.5 h-5 md:h-7 bg-violet-200 rounded-full" />
);
const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="px-4 py-2 text-ink-soft font-semibold italic">{children}</p>
);
