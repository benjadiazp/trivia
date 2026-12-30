// What the map can say about the things on it (src/data/landmarks.json):
// the great buildings, gates and pools of the researched towns, the named
// people, and the kinds of things (a house, a winepress, a sheep). Shared by
// the scene (inspect.ts: name tags, picking) and the info card
// (Inspector.tsx), so both name a thing the same way.
import data from "@/data/landmarks.json";
import siteData from "@/data/sites.json";
import townData from "@/data/towns.json";

export type Landmark = {
  tag: string;
  what: string;
  summary: string;
  refs: string[];
  sources: string[];
  priority: number;
  events?: string[];
  stood?: string;
  stoodSource?: string;
  /** Where it stood is not certain (the research marks it "(?)"). */
  uncertain?: boolean;
};
export type GateInfo = { tag: string; summary: string; refs: string[]; sources: string[]; priority: number };
export type KindInfo = { name: string; group: string; about: string; refs: string[] };

export const LANDMARKS = data.landmarks as Record<string, Landmark>;
export const GATES = data.gates as Record<string, GateInfo>;
export const KINDS = data.kinds as Record<string, KindInfo>;
export const GROUPS = data.groups as Record<string, string>;
const ERA_NAMES = data.eras as Record<string, string>;
/** Models that are one particular thing (Rahab's house), by landmark id. */
export const MODEL_LANDMARKS = data.models as Record<string, string>;
/** Models of a named person whose id in people.json differs (elias → elias-1). */
const PERSON_OF_MODEL = data.people as Record<string, string>;

/** "Puerta de Efraín" → "puerta-de-efrain". */
export const slug = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export const gateKey = (town: string, name: string) => `${town}/${slug(name)}`;

/** The kind of thing a model is (houses come in several models per style: house-isr-m0, -m1...; the trees grown in code in variants: oak-0, oak-1..., trees.ts). */
export const kindOf = (model: string): KindInfo | undefined => KINDS[model] ?? KINDS[model.replace(/-m\d+$|(?<=^(terebinth|oak|juniper|poplar|reeds|cottage))-\d+$/, "")];

/** The person a model stands for, if it is a named character. */
export const personOfModel = (model: string, isPerson: (id: string) => boolean): string | undefined => {
  const id = PERSON_OF_MODEL[model] ?? model;
  return isPerson(id) ? id : undefined;
};

type Building = { id: string; name: string; from?: number; until?: number; model?: string };
type Era = { id: string; from: number; until: number; buildings: Building[]; water: Building[]; gates: { name: string }[] };
/** The great buildings made in code of towns without a researched plan (sites.json), as towns with one long era: a modelled one is named by its model. */
export const siteTowns = <B>() =>
  Object.entries((siteData as unknown as { sites: Record<string, (B & { model?: string })[]> }).sites).map(([id, list]) => ({ id, eras: [{ id: "", from: -Infinity, until: Infinity, buildings: list.filter((b) => !b.model) as B[], water: [] as B[], gates: [] as { name: string; lat: number; lon: number }[] }] }));
const TOWNS = [...(townData as unknown as { towns: { id: string; eras: Era[] }[] }).towns, ...siteTowns<Building>()];

/**
 * When a building stands on the map: its own years where the research
 * gives them (built, destroyed), otherwise only the periods of the town it
 * appears in. Era bounds are not the building's dates, so they are never
 * shown as such.
 */
export function standing(id: string): { own: { from?: number; until?: number }; eras: string[]; town?: string } {
  const own: { from?: number; until?: number } = {};
  const eras: string[] = [];
  let town: string | undefined;
  for (const t of TOWNS)
    for (const era of t.eras)
      for (const b of [...era.buildings, ...era.water]) {
        if (b.id !== id) continue;
        town = t.id;
        if (b.from != null) own.from = Math.min(own.from ?? Infinity, b.from);
        if (b.until != null) own.until = Math.max(own.until ?? -Infinity, b.until);
        const name = ERA_NAMES[`${t.id}/${era.id}`];
        if (name && !eras.includes(name)) eras.push(name);
      }
  return { own, eras, town };
}

/** The periods in which a gate of a town is on the map. */
export function gateEras(key: string): string[] {
  const eras: string[] = [];
  for (const t of TOWNS)
    for (const era of t.eras)
      if (era.gates.some((g) => gateKey(t.id, g.name) === key)) {
        const name = ERA_NAMES[`${t.id}/${era.id}`];
        if (name && !eras.includes(name)) eras.push(name);
      }
  return eras;
}

/** A tag for a research name that has no entry: "Palacio de Herodes (residencia…)" → "Palacio de Herodes". */
export const shortName = (name: string) => name.replace(/\s*\(.*?\)\s*/g, " ").split(" / ")[0].trim();
