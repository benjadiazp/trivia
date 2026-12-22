// People made from another person's model (src/data/aliases.json): the same
// files, clips and skeleton, in clothes of their own fixed colours
// (webgpu/dress.ts) with pieces of their own (webgpu/garments.ts: headgear,
// aprons, loads). An alias is a model like any other everywhere a model id
// works; only what loads, dresses and bakes it asks for its base here.
//
// The data: `bases` names the garments of each base's picture by its colour
// groups (src/data/dress-zones.json); an alias's `looks` paint garments by
// those names (what isn't named stays as the base has it), `bands` paint
// strips of the cloth by height ([from, to, stripes of this width (0: solid),
// colour], in metres). A crowd's kind has a few looks, dealt out by where
// the copy stands; `named` is one person of the Bible, always the same.
// Kept free of three.js: the towns' worker reads it too.
import data from "@/data/aliases.json";
import ZONES from "@/data/dress-zones.json";

type Paint = string | [number, number, number, string][];
export type Worn = { piece: string; colour: string };
export type Alias = { base: string; named?: boolean; carries?: boolean; looks: Record<string, Paint>[]; wears?: Worn[] };

export const ALIASES = data.aliases as unknown as Record<string, Alias>;
/** The garments of a base's picture: name -> its colour groups. */
export const GARMENTS = data.bases as Record<string, Record<string, number[]>>;

/** The model whose files a model is drawn from: its own, or its base's. */
export const baseOf = (model: string) => ALIASES[model]?.base ?? model;

/** One of the crowd (not a named character, a soldier or a priest in uniform): each copy differs a little from the next. */
export const isGeneric = (model: string) => (ALIASES[model] ? !ALIASES[model].named : model in ZONES && !(ZONES as Record<string, { fixed?: boolean }>)[model].fixed);

// Every look of every alias in one list: a copy's code holds a number in it.
type Look = { alias: string; base: string; paint: Record<string, Paint> };
export const LOOKS: Look[] = [];
const firstLook: Record<string, number> = {};
for (const [id, a] of Object.entries(ALIASES)) {
  firstLook[id] = LOOKS.length;
  for (const paint of a.looks) LOOKS.push({ alias: id, base: a.base, paint });
}
/** The number of an alias's look (`r` in [0, 1) picks among them). */
export const lookOf = (alias: string, r = 0) => firstLook[alias] + Math.min(ALIASES[alias].looks.length - 1, Math.floor(r * ALIASES[alias].looks.length));
