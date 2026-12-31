// Choose the historical layout before scheduling any terrain or model work.
import { RUINED, TOWNS, generatedEra, type BuildContext, type Building, type Era, type TownPlace } from "./townData";
import { overgrown, stoodBefore } from "./townRuins";
import { guardOf, planKey } from "./townPlan";

export type TownPlan = { id: string; era: Era; key: string };

export function standingIn(b: Building, year: number) {
  return (b.from == null || year >= b.from) && (b.until == null || year < b.until);
}

// An adjacent year can use exactly the same town. Include everything
// that may change within an era, including gate guards and approach roads.
export function townKey(id: string, era: Era, year: number, roads: string) {
  const buildings = era.buildings.filter((b) => standingIn(b, year)).map((b) => b.id);
  const walls = era.inner.filter((w) => w.from == null || year >= w.from).length;
  return `${id}|${era.id}|${guardOf(year, era.look, id)}|${buildings.join(",")}|${walls}|${roads}${stoodBefore(id, era) ? `|weeds${overgrown(era, year)}` : ""}`;
}

export function createTownCatalog(ctx: BuildContext, places: TownPlace[], keepYears: number) {
  const realCenter = new Map<string, [number, number]>();
  for (const t of TOWNS) {
    const c = ctx.centerOf(t.id);
    if (c) realCenter.set(t.id, ctx.project(...c));
  }
  // Every other place's, for telling how far its town is before it is built.
  const placeCenter = new Map(places.map((p) => [p.id, ctx.project(p.lat, p.lon)] as const));

  // Highways affect gate positions. Keep plans from only the last few
  // years so scrubbing the timeline does not retain every highway layout.
  const generated = new Map<string, Era>();
  const history: Set<string>[] = [];
  let usedNow = new Set<string>();
  const generatedFor = (p: TownPlace, year: number, roads: string) => {
    const key = `${p.id}|${planKey(p, year)}|${roads}`;
    usedNow.add(key);
    let era = generated.get(key);
    if (!era) {
      era = generatedEra(p, year, ctx).era;
      generated.set(key, era);
    }
    return era;
  };
  const pruneGenerated = () => {
    history.push(usedNow);
    usedNow = new Set();
    if (history.length > keepYears) history.shift();
    for (const key of generated.keys()) if (!history.some((s) => s.has(key))) generated.delete(key);
  };

  const forYear = (year: number): TownPlan[] => {
    const roads = ctx.roads().key;
    const list: TownPlan[] = [];
    const add = (id: string, era: Era) => list.push({ id, era, key: townKey(id, era, year, roads) });
    const planned = new Set<string>();
    for (const t of TOWNS) {
      const era = t.eras.find((e) => year >= e.from && year < e.until);
      if (era && realCenter.has(t.id)) {
        add(t.id, era);
        planned.add(t.id);
      }
    }
    for (const p of places) {
      if (planned.has(p.id) || (p.from != null && year < p.from)) continue;
      // A city that is no more: its ruins, as what happened to it left them.
      const ruined = RUINED[p.id]?.find((r) => year >= r.from && year < r.until);
      const fate = ruined?.fate ?? (p.until != null && year >= p.until ? p.fate : undefined);
      if (p.until != null && year >= p.until && !fate) continue;
      const base = generatedFor(p, year, roads);
      // A researched town in years its plan doesn't cover (Jericó rebuilt) gets a generated one.
      add(p.id, fate ? { ...base, id: `ruins-${fate}`, fate, razed: true } : base);
    }
    return list;
  };

  return { forYear, pruneGenerated, realCenter, placeCenter };
}
