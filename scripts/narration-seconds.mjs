// How long each of the map narrator's recordings lasts, into
// src/data/narration-seconds.json, for the durations in «Historias»
// (src/app/estudio/mapa/stories.ts). Run it after recording map lines:
//
//   node scripts/narration-seconds.mjs          writes the file
//
// check-atlas.mjs reads `narrationSeconds` to say when the file is out of date.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { events } from "../src/app/estudio/mapa/atlas.mjs";
import { narrationKey } from "../src/app/estudio/mapa/narrationKey.mjs";
import { storyStepToSpeech } from "../src/app/spokenText.mjs";

const root = new URL("../", import.meta.url);
export const NARRATION_FILE = new URL("src/data/narration-seconds.json", root);

// MPEG audio layer III: kbit/s by index, and samples a second.
const KBPS = { 1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], 2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160] };
const RATES = [44100, 48000, 32000];

/** An MP3's length in seconds: its frames counted, so no ffmpeg is needed. */
function mp3Seconds(b) {
  // Past the ID3 tag at the start, if any.
  let i = b.toString("latin1", 0, 3) === "ID3" ? 10 + ((b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9]) : 0;
  let seconds = 0;
  while (i + 4 <= b.length) {
    const version = (b[i + 1] >> 3) & 3; // 3: MPEG-1, 2: MPEG-2, 0: MPEG-2.5
    const layer3 = ((b[i + 1] >> 1) & 3) === 1;
    const kbps = KBPS[version === 3 ? 1 : 2][b[i + 2] >> 4];
    const rate = RATES[(b[i + 2] >> 2) & 3] / (version === 3 ? 1 : version === 2 ? 2 : 4);
    if (b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0 || version === 1 || !layer3 || !kbps || !rate) {
      i++;
      continue;
    }
    const samples = version === 3 ? 1152 : 576;
    seconds += samples / rate;
    i += Math.floor(((samples / 8) * kbps * 1000) / rate) + ((b[i + 2] >> 1) & 1);
  }
  return seconds;
}

/** The recorded story steps' lengths, by narrationKey. */
export function narrationSeconds() {
  const clips = JSON.parse(readFileSync(new URL("src/data/voice-clips.json", root), "utf8")).mapa ?? {};
  const out = {};
  for (const e of events) {
    const text = storyStepToSpeech(e);
    if (clips[text]) out[narrationKey(text)] = Math.round(mp3Seconds(readFileSync(new URL(`public${clips[text]}`, root))) * 10) / 10;
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const all = narrationSeconds();
  writeFileSync(NARRATION_FILE, JSON.stringify(all, null, 0).replaceAll(",", ",\n") + "\n");
  const list = Object.values(all);
  console.log(`${list.length} recordings, ${Math.round(list.reduce((a, b) => a + b, 0))} s in all`);
}
