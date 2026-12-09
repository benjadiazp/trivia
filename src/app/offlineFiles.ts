import recordedClips from "@/data/voice-clips.json";
import { PHOTOS_PER_ANIMAL, animals, photoPath } from "@/data/prizes";
import terrain from "../../public/terrain/terrain.json";
import { SFX_FILES } from "./sfx";

// What each "save for offline" button downloads. The service worker adds the
// scripts and styles the pages use. Loaded only when needed: the recordings
// list is large. `prune`: saved files in these folders that the list no
// longer names are old versions, deleted when this group is saved.
export type OfflineGroup = "juegos" | "estudio";
export type OfflineList = { pages: string[]; files: string[]; prune: string[] };

export const offlineFiles = (group: OfflineGroup): OfflineList =>
  group === "juegos"
    ? {
        // The games: every voice recording, the sound effects and every prize photo.
        pages: ["/", "/trivia", "/rosco", "/quien-soy"],
        files: [
          ...Object.values(recordedClips).flatMap((clips) => Object.values(clips)),
          ...SFX_FILES,
          ...animals.flatMap((animal) => Array.from({ length: PHOTOS_PER_ANIMAL }, (_, i) => photoPath(animal.slug, i + 1))),
        ],
        prune: ["/audio/"],
      }
    : {
        // The study tools: the genealogy and the map, with all its terrain,
        // the fine tiles of the land of Israel included.
        pages: ["/", "/estudio/genealogia", "/estudio/mapa"],
        files: [
          "/terrain/terrain.json",
          terrain.regions.wide.file,
          terrain.regions.detail.file,
          terrain.regions.wide.color.file,
          terrain.regions.detail.color.file,
          terrain.regions.fine.color.file,
          ...Object.values(terrain.regions.fine.tiles),
        ],
        prune: ["/terrain/"],
      };
