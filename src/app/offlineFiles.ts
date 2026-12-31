import recordedClips from "@/data/voice-clips.json";
import { PHOTOS_PER_ANIMAL, animals, photoPath } from "@/data/prizes";
import terrain from "../../public/terrain/terrain.json";
import models from "@/data/models.json";
import cards from "@/data/cards.json";
import { SFX_FILES } from "./sfx";
import { MAP_SOUND_FILES } from "./estudio/mapa/ambience";
import { MEMORY_TIER } from "./estudio/mapa/memory";
import music from "@/data/music.json";
import { OFFLINE_PAGES, type OfflineGroup } from "./offlinePages";

// What each "save for offline" button downloads. The service worker adds the
// scripts and styles the pages use. Loaded only when needed: the recordings
// list is large. `prune`: saved files in these folders that the list no
// longer names are old versions, deleted when this group is saved.
export type OfflineList = { group: OfflineGroup; pages: string[]; files: string[]; prune: string[] };

export const offlineFiles = (group: OfflineGroup): OfflineList =>
  group === "juegos"
    ? {
        // The games: every voice recording, the sound effects and every prize photo.
        group,
        pages: OFFLINE_PAGES[group],
        files: [
          ...Object.entries(recordedClips).flatMap(([game, clips]) => (game === "mapa" ? [] : Object.values(clips))),
          ...SFX_FILES,
          // Plays at the first tap so Safari lets the recordings play later.
          "/audio/silence.mp3",
          ...animals.flatMap((animal) => Array.from({ length: PHOTOS_PER_ANIMAL }, (_, i) => photoPath(animal.slug, i + 1))),
        ],
        // Not /audio/mapa/: the map's narration belongs to the study tools.
        prune: ["/audio/trivia/", "/audio/rosco/", "/audio/quien/"],
      }
    : {
        // The study tools: the genealogy and the map, with all its terrain,
        // the fine tiles of the land of Israel included (~100 m and ~30 m).
        group,
        pages: OFFLINE_PAGES[group],
        files: [
          "/terrain/terrain.json",
          "/audio/silence.mp3",
          terrain.regions.wide.file,
          terrain.regions.detail.file,
          terrain.regions.wide.color.file,
          terrain.regions.detail.color.file,
          terrain.regions.fine.color.file,
          ...Object.values(terrain.regions.fine.tiles),
          // The land of Israel at ~30 m (about 17 MB).
          ...Object.values(terrain.regions.ultra.tiles),
          // The narrator, and the 3D models at every level of detail.
          ...Object.values(recordedClips.mapa ?? {}),
          // Each device its own set (estudio/mapa/models.ts): the phones' budget
          // the KTX2 pictures, the rest WebP. A device that changes sets has
          // the other pruned.
          // The Mixamo people share one motions file: listed once.
          ...new Set(Object.values(models).flatMap((m) => [...(MEMORY_TIER === "low" && "ktx2" in m ? m.ktx2 : m.files), ...("anim" in m ? [m.anim.file] : [])])),
          // Their pictures' transcoder (KTX2, estudio/mapa/gltf.ts BASIS_FILES;
          // named here so the home page doesn't load three's loaders).
          "/basis/basis_transcoder.js",
          "/basis/basis_transcoder.wasm",
          // The models' cards, baked offline (scripts/bake-cards.mjs).
          ...Object.values(cards as Record<string, { file: string }>).map((c) => c.file),
          // The sounds of the land and of the stories.
          ...MAP_SOUND_FILES,
          // The stories' music (named by content, so old takes are pruned).
          ...Object.values(music).map((m) => m.file),
        ],
        prune: ["/terrain/", "/audio/mapa/", "/audio/musica/", "/models/"],
      };
