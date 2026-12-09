// Records the Bible map's music with ElevenLabs (music_v2_5): beds that loop
// under a story step and short hits timed to a moment of it (the walls of
// Jericó falling, the sea opening). Played by src/app/estudio/mapa/score.ts.
//
//   node --env-file=.env scripts/generate-music.mjs [--only journey,triumph] [--force] [--dry-run]
//   (or: npm run music -- --only triumph)
//
// Each cue is downloaded once (the raw take is kept outside the repo, in
// ~/trivia-research-cache/music-raw/, so it can be processed again for free),
// then: leading silence trimmed, loudness evened out (normalize-audio.mjs,
// stereo), saved as public/audio/musica/<name>.<hash>.mp3 (the name changes
// with the content, so the saved offline copy never goes stale) and listed in
// src/data/music.json with its length and, for a hit, when its peak comes.
// `--reprocess` redoes that from the raw takes without calling ElevenLabs.
//
// Costs credits: no retries, and the batch is refused if it would go past
// what is left. Needs ELEVENLABS_API_KEY (in .env, never committed) and ffmpeg.
import { createHash } from "crypto";
import { execFileSync } from "child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "fs";
import { homedir } from "os";
import { join } from "path";
import { hasFfmpeg, normalizeLoudness } from "./normalize-audio.mjs";

const MODEL = "music_v2_5";
// Measured on the first batch (2026-12-09: 12 cues, 408 s, about 5,300 credits).
const CREDITS_PER_SECOND = Number(process.env.MUSIC_CREDITS_PER_SECOND ?? 14);

// Shared colour of the whole score: timeless, ancient Near East, original.
const COLOUR =
  "Original instrumental score for an animated Bible map, timeless ancient Near Eastern colour, acoustic instruments only. No vocals with words, no modern drum kit, no synthesizers, no electric guitar.";
// Beds loop under a step, so they must not build up or end.
const BED = "Starts immediately at full texture with no intro, keeps one steady level and texture throughout, no climax, no ending, so it can loop seamlessly.";

// name → what to record. `kind`: "bed" loops, "hit" plays once at a moment.
export const CUES = {
  journey: {
    kind: "bed",
    seconds: 40,
    mood: "travel, hopeful wandering",
    prompt: "A caravan on the road through open hills: oud plucking a gentle modal melody, a ney flute answering it, frame drum and small hand drums in a steady walking rhythm around 90 BPM, a warm low string drone. Hopeful, wandering, unhurried.",
  },
  pastoral: {
    kind: "bed",
    seconds: 40,
    mood: "peaceful village, Galilee",
    prompt: "A quiet village by a lake in the morning: a lyre playing soft arpeggios, a wooden shepherd's flute melody, a gentle hand drum, light warm strings. Peaceful, simple, warm, around 75 BPM.",
  },
  sacred: {
    kind: "bed",
    seconds: 40,
    mood: "solemn, sacred (Sinaí, the tabernacle, God speaking)",
    prompt: "Solemn and reverent: deep sustained low strings and a drone, a soft wordless choir singing long vowels, a distant low horn sounding a long note now and then, very slow, no beat. Holiness and awe on a desert mountain.",
  },
  creation: {
    kind: "bed",
    seconds: 48,
    mood: "creation, calm vast wonder",
    prompt: "Vast and calm wonder, light coming into emptiness: shimmering high strings, slowly blooming harp and lyre figures, a soft wordless choir far away, gentle deep orchestral swells, serene and expansive, very slow, no percussion.",
  },
  lament: {
    kind: "bed",
    seconds: 36,
    mood: "grief, mourning (deaths of Aarón, Moisés)",
    prompt: "Mourning for a great leader: a slow solo ney flute lament over a low string drone, sparse oud notes, a soft cello line, quiet and sorrowful but dignified, very slow, no percussion.",
  },
  pursuit: {
    kind: "bed",
    seconds: 32,
    mood: "suspense, pursuit at night (the Red Sea)",
    prompt: "Suspense at night, an army of chariots closing in: a driving ostinato of low frame drums and deep war drums around 120 BPM, tense staccato low strings, dark low brass swells, rattling percussion. Dread and urgency, nothing resolves.",
  },
  battle: {
    kind: "bed",
    seconds: 32,
    mood: "epic march, battle (Jericó, Gabaón)",
    prompt: "An ancient army marching in silence around a walled city: heavy steady war drums around 96 BPM, a low brass and string ostinato, determined and mighty, the tension held tight. No horn calls or solo trumpets.",
  },
  storm: {
    kind: "bed",
    seconds: 32,
    mood: "storm, danger at sea (Jesús calms the sea, Paul's shipwreck)",
    prompt: "A small boat in a violent storm at sea: churning low string tremolo, surging orchestral swells like waves, pounding drums, rising string runs like wind, dark dissonant low brass. Fear and danger.",
  },
  explore: {
    kind: "bed",
    seconds: 60,
    mood: "gentle bed while exploring the map",
    prompt: "A very gentle, sparse background: soft oud and lyre notes far apart, a quiet low drone, an occasional breath of ney flute, lots of space, calm and unobtrusive, no beat.",
  },
  miracle: {
    kind: "hit",
    seconds: 12,
    mood: "awe, miracle swell (the sea parting, the pillar of fire)",
    prompt: "A miracle: starts softly with shimmering strings and rises within four seconds to a radiant full orchestra and wordless choir chord, held with bells and harp, then slowly fades away. Majestic and holy.",
  },
  triumph: {
    kind: "hit",
    seconds: 12,
    mood: "epic triumph (Jericó's walls fall; victory)",
    prompt: "Begins instantly on the very first beat with a huge hit of war drums and a full brass, strings and wordless choir chord, victorious and epic, a drum roll, then the chord rings out majestically and fades.",
  },
  stillness: {
    kind: "hit",
    seconds: 12,
    mood: "sudden calm after the storm",
    prompt: "Sudden calm after a storm: a soft warm sustained string chord with gentle harp, a quiet wordless choir, peaceful wonder and relief, fading out slowly.",
  },
};

const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? undefined : args[i + 1];
};
const only = arg("only")?.split(",");
const force = args.includes("--force");
const dryRun = args.includes("--dry-run");
const reprocess = args.includes("--reprocess");

const unknown = (only ?? []).filter((name) => !CUES[name]);
if (unknown.length) {
  console.error(`Unknown cue: ${unknown.join(", ")}. Known: ${Object.keys(CUES).join(", ")}`);
  process.exit(1);
}

const root = new URL("..", import.meta.url).pathname;
const out = join(root, "public/audio/musica");
const manifestPath = join(root, "src/data/music.json");
const rawDir = join(homedir(), "trivia-research-cache/music-raw");
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : {};
const rawOf = (name) => join(rawDir, `${name}.mp3`);

const todo = Object.keys(CUES)
  .filter((name) => !only || only.includes(name))
  .filter((name) => (reprocess ? existsSync(rawOf(name)) : force || !manifest[name]));
const seconds = todo.reduce((sum, name) => sum + CUES[name].seconds, 0);
const estimate = Math.round(seconds * CREDITS_PER_SECOND);
console.log(
  `${reprocess ? "To process again" : "To record"}: ${todo.length} cues (${todo.join(", ") || "none"}), ${seconds} s of music` +
    (reprocess || !CREDITS_PER_SECOND ? "." : `, about ${estimate.toLocaleString("es")} credits.`)
);
if (dryRun || !todo.length) process.exit(0);
if (!hasFfmpeg()) {
  console.error("ffmpeg is needed to process the music.");
  process.exit(1);
}

// --- Processing --------------------------------------------------------------

const pcm = (path, rate) =>
  execFileSync("ffmpeg", ["-hide_banner", "-nostats", "-i", path, "-ac", "1", "-ar", String(rate), "-f", "f32le", "-"], {
    maxBuffer: 1 << 28,
    stdio: ["ignore", "pipe", "ignore"],
  });

/** Loudness in 50 ms windows (RMS), from a mono decode at 8 kHz. */
const envelope = (path) => {
  const buf = pcm(path, 8000);
  const samples = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
  const win = 400;
  const out = [];
  for (let i = 0; i + win <= samples.length; i += win) {
    let s = 0;
    for (let j = i; j < i + win; j++) s += samples[j] * samples[j];
    out.push(Math.sqrt(s / win));
  }
  return out;
};

const duration = (path) =>
  Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path], { encoding: "utf8" }).trim());

const process1 = (name) => {
  const cue = CUES[name];
  mkdirSync(out, { recursive: true });
  const tmp = join(out, `${name}.tmp.mp3`);
  // Leading silence off, so a hit starts where it is scheduled.
  execFileSync("ffmpeg", [
    "-hide_banner", "-nostats", "-y", "-i", rawOf(name),
    "-af", "silenceremove=start_periods=1:start_threshold=-55dB:start_silence=0.02",
    "-ar", "48000", "-c:a", "libmp3lame", "-b:a", "192k", tmp,
  ], { stdio: "ignore" });
  normalizeLoudness(tmp, { channels: 2, bitrate: "160k", rate: 48000 });
  if (cue.kind === "bed") {
    // A take that fades out at its end would dip where the loop joins:
    // cut it where it last plays at its usual level (within 10 dB of the median).
    const env = envelope(tmp);
    const median = [...env].sort((x, y) => x - y)[Math.floor(env.length / 2)];
    let last = env.length - 1;
    while (last > 0 && env[last] < median * 0.32) last--;
    const end = (last + 1) * 0.05;
    if (end < duration(tmp) - 0.3) {
      const cut = join(out, `${name}.cut.mp3`);
      execFileSync("ffmpeg", ["-hide_banner", "-nostats", "-y", "-i", tmp, "-t", String(end), "-c:a", "libmp3lame", "-b:a", "160k", cut], { stdio: "ignore" });
      renameSync(cut, tmp);
    }
  }
  const entry = { kind: cue.kind, duration: Math.round(duration(tmp) * 1000) / 1000 };
  if (cue.kind === "hit") {
    // The hit: where the music first reaches 70 % of its loudest.
    const env = envelope(tmp);
    const max = Math.max(...env);
    entry.hitAt = Math.round(env.findIndex((v) => v >= max * 0.7) * 50) / 1000;
  }
  const hash = createHash("sha256").update(readFileSync(tmp)).digest("hex").slice(0, 10);
  const file = `${name}.${hash}.mp3`;
  // Older takes of this cue go.
  for (const f of readdirSync(out)) if (f.startsWith(`${name}.`) && f !== file && f !== `${name}.tmp.mp3` && f !== `${name}.cut.mp3`) unlinkSync(join(out, f));
  renameSync(tmp, join(out, file));
  manifest[name] = { file: `/audio/musica/${file}`, ...entry };
  writeFileSync(manifestPath, JSON.stringify(sortKeys(manifest), null, 2) + "\n");
  console.log(`  ${name}: ${entry.duration} s${entry.hitAt != null ? `, hit at ${entry.hitAt} s` : ""} → ${file}`);
};
const sortKeys = (o) => Object.fromEntries(Object.keys(CUES).filter((k) => o[k]).map((k) => [k, o[k]]));

if (reprocess) {
  for (const name of todo) process1(name);
  process.exit(0);
}

// --- Recording ----------------------------------------------------------------

if (!process.env.ELEVENLABS_API_KEY) {
  console.error("ELEVENLABS_API_KEY is not set. Run with: node --env-file=.env scripts/generate-music.mjs ...");
  process.exit(1);
}
const { ElevenLabsClient } = await import("@elevenlabs/elevenlabs-js");
const client = new ElevenLabsClient();
const credits = async () => {
  const s = await client.user.subscription.get();
  return s.characterLimit - s.characterCount;
};
let left = await credits();
console.log(`Credits remaining: ${left.toLocaleString("es")}.`);
if (CREDITS_PER_SECOND && estimate > left) {
  console.error("Not enough credits for this batch: record fewer cues with --only.");
  process.exit(1);
}
mkdirSync(rawDir, { recursive: true });

let failed = 0;
for (const name of todo) {
  const cue = CUES[name];
  const need = cue.seconds * CREDITS_PER_SECOND;
  if (need > left) {
    console.error(`Stopped before ${name}: it needs about ${Math.round(need)} credits and ${left} are left.`);
    failed++;
    break;
  }
  try {
    const audio = await client.music.compose({
      prompt: `${COLOUR} ${cue.prompt} ${cue.kind === "bed" ? BED : ""}`.trim(),
      musicLengthMs: cue.seconds * 1000,
      modelId: MODEL,
      forceInstrumental: true,
      outputFormat: "mp3_48000_192",
    });
    const chunks = [];
    for await (const chunk of audio) chunks.push(chunk);
    // The raw take first: processing can be redone from it for free.
    writeFileSync(rawOf(name), Buffer.concat(chunks));
    const now = await credits();
    console.log(`Recorded ${name} (${cue.seconds} s): ${(left - now).toLocaleString("es")} credits, ${now.toLocaleString("es")} left.`);
    left = now;
    process1(name);
  } catch (error) {
    // No retry: a second try would be charged again.
    failed++;
    console.error(`Failed: ${name}: ${error?.message ?? error}`);
  }
}
if (failed) process.exit(1);
