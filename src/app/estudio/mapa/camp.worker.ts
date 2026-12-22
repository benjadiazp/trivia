// The camp's layout off the main thread (campLayout.ts layoutSteps): in
// budgeted steps between frames, Sinaí's ~0.45 s of work took ~2 s to come on
// the Mac and 10-20 s on a phone when a story step was opened directly.
import { layoutSteps, packLayout, STAYS, type LatLon, type PackedLayout } from "./campLayout";
import { runAll } from "./frameWork";

/** Which camp, and the few points of its projection the layout needs (world units). */
export type CampAsk = { seq: number; stay: string; year: number; center: [number, number]; meeting?: [number, number]; perMeter: { lat: number; lon: number } };
export type CampAnswer = { seq: number; layout: PackedLayout } | { seq: number; error: string };

const scope = self as unknown as { onmessage: ((e: MessageEvent<CampAsk>) => void) | null; postMessage(m: CampAnswer, transfer?: Transferable[]): void };
scope.onmessage = ({ data: ask }) => {
  try {
    const stay = STAYS.find((s) => s.id === ask.stay)!;
    const centre = (lat: number, lon: number): LatLon => (stay.meeting && ask.meeting && lat === stay.meeting[0] && lon === stay.meeting[1] ? ask.meeting : ask.center);
    const { packed, transfer } = packLayout(runAll(layoutSteps(stay, ask.year, centre, ask.perMeter)));
    scope.postMessage({ seq: ask.seq, layout: packed }, transfer);
  } catch (e) {
    scope.postMessage({ seq: ask.seq, error: String(e) });
  }
};
