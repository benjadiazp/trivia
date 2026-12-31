// The pages of each "save for offline" group. Apart from offlineFiles.ts, whose
// list of recordings is too large for every page to carry.
export type OfflineGroup = "juegos" | "estudio";

export const OFFLINE_PAGES: Record<OfflineGroup, string[]> = {
  juegos: ["/", "/trivia", "/rosco", "/quien-soy"],
  estudio: ["/", "/estudio/genealogia", "/estudio/mapa"],
};
