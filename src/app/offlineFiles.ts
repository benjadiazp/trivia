import recordedClips from "@/data/voice-clips.json";
import { PHOTOS_PER_ANIMAL, animals, photoPath } from "@/data/prizes";
import { SFX_FILES } from "./sfx";

// Everything the games need without internet: the pages (the service worker
// adds the scripts and styles they use), every voice recording, the sound
// effects and every prize photo. Loaded only when needed: the recordings
// list is large.
export const offlineFiles = () => ({
  pages: ["/", "/trivia", "/rosco", "/quien-soy", "/estudio/genealogia", "/estudio/mapa"],
  files: [
    ...Object.values(recordedClips).flatMap((clips) => Object.values(clips)),
    ...SFX_FILES,
    // The Bible map's terrain.
    "/terrain/terrain.json",
    "/terrain/wide.bin",
    "/terrain/detail.bin",
    ...animals.flatMap((animal) =>
      Array.from({ length: PHOTOS_PER_ANIMAL }, (_, i) => photoPath(animal.slug, i + 1))
    ),
  ],
});
