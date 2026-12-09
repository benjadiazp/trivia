// Records the games' spoken lines with ElevenLabs.
//
//   node --env-file=.env scripts/generate-voice.mjs --game trivia [--limit 25] [--dry-run]
//   (or: npm run voice -- --game trivia --dry-run)
//
// Each clip is saved under public/audio/<game>/ and listed in
// src/data/voice-clips.json under the exact text the game speaks. A clip is
// only generated when its text, voice or model changed, so running it again
// costs nothing. Lines without a clip are read by the browser voice.
//
// Needs ELEVENLABS_API_KEY in the environment (it is in .env, never committed).
import { createHash } from "crypto";
import { fileURLToPath } from "url";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "fs";
import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";
import { loadQuestions } from "./questions-lib.mjs";
import { loadDefinitions } from "./definitions-lib.mjs";
import { QUIEN_CAST } from "./quien-cast.mjs";
import { hasFfmpeg, normalizeLoudness } from "./normalize-audio.mjs";
import {
  CORRECT_REACTIONS,
  LETTER_NAMES,
  letterToSpeech,
  optionToSpeech,
  ROSCO_COMPLETED,
  ROSCO_RATINGS,
  ROSCO_TIME_UP,
  correctAnswerToSpeech,
  hintToSpeech,
  prizeToSpeech,
  TIE,
  questionToSpeech,
  quienScoreToSpeech,
  revealToSpeech,
  roscoNextTeamToSpeech,
  roscoScoreToSpeech,
  roscoTieToSpeech,
  roscoWinnerToSpeech,
  securedToSpeech,
  streakToSpeech,
  toSpokenText,
  turnToSpeech,
  winnerToSpeech,
  storyStepToSpeech,
} from "../src/app/spokenText.mjs";
import { events as mapEvents } from "../src/app/estudio/mapa/atlas.mjs";

const MODEL = "eleven_v4";
const OUTPUT_FORMAT = "mp3_44100_128";
const VOICES = {
  trivia: { id: "Czw3Dn181ypdrCOnPfif", name: "Brian C" },
  rosco: { id: "5DNzTfqDG1Uzjm14YPS0", name: "Ale" },
  quien: { id: "Czw3Dn181ypdrCOnPfif", name: "Brian C" },
  // The map's narrator reads each step of a story as Play tells it.
  mapa: { id: "Czw3Dn181ypdrCOnPfif", name: "Brian C" },
};
const DEFAULT_TEAMS = ["Equipo 1", "Equipo 2"];
const SOLO_QUESTIONS = 15; // longest possible streak
const QUIEN_MAX_POINTS = 8 * 5; // characters per game × points for the first clue

const root = new URL("../", import.meta.url);
const MANIFEST = new URL("src/data/voice-clips.json", root);

const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? undefined : args[i + 1];
};
const game = arg("game");
const limit = arg("limit") ? Number(arg("limit")) : Infinity;
const dryRun = args.includes("--dry-run");
if (!["trivia", "rosco", "quien", "mapa"].includes(game)) {
  console.error("Usage: --game trivia|rosco|quien|mapa [--limit N] [--dry-run]");
  process.exit(1);
}
const voice = VOICES[game];
if (!voice) {
  console.error(`No voice chosen yet for ${game}. Set it in VOICES.`);
  process.exit(1);
}

// What each clip says. `key` is the plain text the game speaks; `script` is
// what the voice reads, with delivery tags and pauses.
const optionsScript = (answers) =>
  answers
    .map((a, i) => `[short pause] ${String.fromCharCode(65 + i)}: ${toSpokenText(a)}.`)
    .join(" ");

const prizeNames = () =>
  [...readFileSync(new URL("src/data/prizes.ts", root), "utf8").matchAll(/name: "([^"]+)"/g)].map((m) => m[1]);

// End of a team game with the default team names.
const teamWinnerClips = () => [
  { key: TIE, script: `[excited] ${TIE}` },
  ...DEFAULT_TEAMS.map((name) => ({ key: winnerToSpeech(name), script: `[excited] ${winnerToSpeech(name)}` })),
];

const triviaClips = () => {
  const { existing, added } = loadQuestions();
  const clips = [
    { key: "¡Perdiste!", script: "[dramatically] ¡Perdiste!" },
    { key: "¡Incorrecto!", script: "[disappointed] ¡Incorrecto!" },
    { key: "¡Se acabó el tiempo!", script: "[dramatically] ¡Se acabó el tiempo!" },
    ...DEFAULT_TEAMS.map((name) => ({
      key: turnToSpeech(name),
      script: `[excited] ${turnToSpeech(name)}`,
    })),
  ];
  clips.push(
    ...CORRECT_REACTIONS.map((line) => ({ key: line, script: `[excited] ${line}` })),
    ...teamWinnerClips(),
    ...Array.from({ length: SOLO_QUESTIONS - 2 }, (_, i) => streakToSpeech(i + 3)).map((line) => ({
      key: line,
      script: `[excited] ${line}`,
    })),
    ...prizeNames().flatMap((name) => [
      { key: securedToSpeech(name), script: `[excited] ${securedToSpeech(name)}` },
      { key: prizeToSpeech(name, true), script: `[excited] ${prizeToSpeech(name, true)}` },
      { key: prizeToSpeech(name, false), script: `[warmly] ${prizeToSpeech(name, false)}` },
    ])
  );
  for (const q of [...existing, ...added]) {
    const answer = q.answers[q.correctAnswerIndex];
    clips.push({
      key: correctAnswerToSpeech(answer),
      script: `La respuesta correcta era... [short pause] ${toSpokenText(answer)}.`,
    });
    clips.push({
      key: questionToSpeech(q),
      script: `[curious] ${toSpokenText(q.question)} ${optionsScript(q.answers)}`,
    });
    // For after 50/50: the question alone, and each option with its letter.
    clips.push({ key: q.question, script: `[curious] ${toSpokenText(q.question)}` });
    q.answers.forEach((option, index) => {
      clips.push({ key: optionToSpeech(option, index), script: optionToSpeech(toSpokenText(option), index) });
    });
    if (q.hint) {
      clips.push({
        key: hintToSpeech(q.hint),
        script: `[warmly] Pista: [short pause] ${toSpokenText(q.hint)}`,
      });
    }
  }
  return clips;
};

const roscoClips = () => {
  // Every letter keeps its recordings, even one off the wheel (too few
  // words), so it comes back without paying for them again.
  const { all: definitions, active } = loadDefinitions();
  const clips = DEFAULT_TEAMS.map((name) => ({
    key: turnToSpeech(name),
    script: `[excited] ${turnToSpeech(name)}`,
  }));
  // The score is read out of the letters on the wheel; the full wheel's
  // lines are kept too, for when every letter has enough words.
  const totals = new Set([Object.keys(active).length, Object.keys(definitions).length]);
  clips.push(
    { key: ROSCO_TIME_UP, script: `[dramatically] ${ROSCO_TIME_UP}` },
    { key: ROSCO_COMPLETED, script: `[excited] ${ROSCO_COMPLETED}` },
    // Team games, with the default team names: after the first team's round,
    // then the winner or a tie (any score up to the full wheel).
    ...Array.from({ length: Math.max(...totals) + 1 }, (_, guessed) => [
      {
        key: roscoNextTeamToSpeech(DEFAULT_TEAMS[0], guessed, DEFAULT_TEAMS[1]),
        script: roscoNextTeamToSpeech(DEFAULT_TEAMS[0], guessed, DEFAULT_TEAMS[1]),
      },
      { key: roscoTieToSpeech(guessed), script: `[excited] ${roscoTieToSpeech(guessed)}` },
      ...DEFAULT_TEAMS.map((name) => ({
        key: roscoWinnerToSpeech(name, guessed),
        script: `[excited] ${roscoWinnerToSpeech(name, guessed)}`,
      })),
    ]).flat(),
    ...[...totals].flatMap((letters) =>
      Array.from({ length: letters + 1 }, (_, guessed) => ({
        key: roscoScoreToSpeech(guessed, letters),
        script: roscoScoreToSpeech(guessed, letters),
      }))
    ),
    ...ROSCO_RATINGS.map((line) => ({
      key: line,
      script: `${line === ROSCO_RATINGS[4] ? "[warmly]" : "[excited]"} ${line}`,
    })),
    ...prizeNames().map((name) => ({
      key: prizeToSpeech(name, true),
      script: `[excited] ${prizeToSpeech(name, true)}`,
    }))
  );
  for (const [letter, words] of Object.entries(definitions)) {
    // The letter is its own clip so it stands out; the exclamation alone gives
    // it emphasis (an [excited] tag made it shout).
    clips.push({
      key: letterToSpeech(letter),
      script: letterToSpeech(letter, LETTER_NAMES[letter]),
    });
    for (const { definition } of words) {
      clips.push({ key: definition, script: toSpokenText(definition) });
    }
  }
  return clips;
};

// ¿Quién soy?: the game lines first, then each character's clues and name
// together, so a run cut short by --limit leaves whole characters recorded.
const quienClips = () => {
  const characters = JSON.parse(readFileSync(new URL("src/data/characters.json", root), "utf8"));
  const clips = [
    ...CORRECT_REACTIONS.map((line) => ({ key: line, script: `[excited] ${line}` })),
    ...teamWinnerClips(),
    ...Array.from({ length: QUIEN_MAX_POINTS + 1 }, (_, points) => ({
      key: quienScoreToSpeech(points, QUIEN_MAX_POINTS),
      script: quienScoreToSpeech(points, QUIEN_MAX_POINTS),
    })),
    ...ROSCO_RATINGS.map((line) => ({
      key: line,
      script: `${line === ROSCO_RATINGS[4] ? "[warmly]" : "[excited]"} ${line}`,
    })),
    ...prizeNames().map((name) => ({
      key: prizeToSpeech(name, true),
      script: `[excited] ${prizeToSpeech(name, true)}`,
    })),
  ];
  // The clues are the character speaking, each with its own voice
  // (quien-cast.mjs). The name and everything else stay with the host.
  for (const { name, clues } of characters) {
    const castVoice = QUIEN_CAST[name];
    if (!castVoice) throw new Error(`No voice for ${name} in scripts/quien-cast.mjs`);
    for (const { text } of clues) {
      clips.push({ key: text, script: `[curious] ${toSpokenText(text)}`, voice: castVoice });
    }
    clips.push({ key: revealToSpeech(name), script: `[excited] ${revealToSpeech(name)}` });
  }
  return clips;
};

// The map: every event, journeys' steps first, in story order.
const mapaClips = () =>
  [...mapEvents]
    .sort((a, b) => (a.journey ? 0 : 1) - (b.journey ? 0 : 1) || a.when - b.when)
    .map((e) => ({ key: storyStepToSpeech(e), script: storyStepToSpeech(e) }));

// One clip per distinct line.
const unique = (clips) => [...new Map(clips.map((c) => [c.key, c])).values()];
const CLIPS = { trivia: triviaClips, rosco: roscoClips, quien: quienClips, mapa: mapaClips };
const allClips = unique(CLIPS[game]());

// A clip may use another voice than the game's (see quienClips).
const voiceOf = (clip) => clip.voice ?? voice;

const fileFor = (clip) => {
  const hash = createHash("sha1")
    .update(JSON.stringify([voiceOf(clip).id, MODEL, OUTPUT_FORMAT, clip.script]))
    .digest("hex")
    .slice(0, 16);
  return `/audio/${game}/${hash}.mp3`;
};

const readManifest = () => (existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, "utf8")) : {});
const clipsForGame = { ...(readManifest()[game] ?? {}) };
// Re-read before writing and change only this game's entries, so runs for
// both games at the same time don't overwrite each other.
const saveManifest = () => {
  const manifest = readManifest();
  manifest[game] = Object.fromEntries(Object.entries(clipsForGame).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + "\n");
};

// Lines that were removed or reworded: drop their entries and old files.
const wanted = new Map(allClips.map((c) => [c.key, fileFor(c)]));
let removed = 0;
for (const [key, file] of Object.entries(clipsForGame)) {
  if (wanted.get(key) !== file) {
    delete clipsForGame[key];
    if (!dryRun) rmSync(new URL(`public${file}`, root), { force: true });
    removed++;
  }
}

// A clip whose file is already on disk is never paid for again, even if the
// list lost track of it: the file name comes from the voice, model and text.
const onDisk = (clip) => existsSync(new URL(`public${fileFor(clip)}`, root));
let adopted = 0;
for (const clip of allClips) {
  if (onDisk(clip) && clipsForGame[clip.key] !== fileFor(clip)) {
    clipsForGame[clip.key] = fileFor(clip);
    adopted++;
  }
}
const isDone = (clip) => clipsForGame[clip.key] === fileFor(clip) && onDisk(clip);
const todo = allClips.filter((c) => !isDone(c)).slice(0, limit);
const characters = todo.reduce((sum, c) => sum + c.script.length, 0);

if (adopted) console.log(`Found ${adopted} recordings on disk that were missing from the list.`);
console.log(`${game}: ${allClips.length} lines, ${allClips.length - allClips.filter((c) => !isDone(c)).length} already recorded, ${removed} outdated removed.`);
const voiceNames = [...new Set(todo.map((clip) => voiceOf(clip).name))];
console.log(
  `To generate now: ${todo.length} clips, about ${characters.toLocaleString("es")} credits, ` +
    (voiceNames.length > 1 ? `${voiceNames.length} voices.` : `voice ${voiceNames[0] ?? voice.name}.`)
);

if (dryRun) {
  console.log("(dry run: nothing generated or deleted)");
  process.exit(0);
}
if (removed || adopted) saveManifest();
if (!todo.length) process.exit(0);

if (!process.env.ELEVENLABS_API_KEY) {
  console.error("ELEVENLABS_API_KEY is not set. Run with: node --env-file=.env scripts/generate-voice.mjs ...");
  process.exit(1);
}
const client = new ElevenLabsClient();

const subscription = await client.user.subscription.get();
const remaining = subscription.characterLimit - subscription.characterCount;
console.log(`Credits remaining: ${remaining.toLocaleString("es")}.`);
if (characters > remaining) {
  console.error("Not enough credits for this batch. Use --limit to generate fewer clips.");
  process.exit(1);
}

// Clips in a cast voice are evened out to the host's loudness (library
// voices are recorded at very different levels).
const needsLevelling = todo.some((clip) => clip.voice);
if (needsLevelling && !hasFfmpeg()) {
  console.error("These clips need ffmpeg to even out their loudness. Install it (brew install ffmpeg).");
  process.exit(1);
}

mkdirSync(new URL(`public/audio/${game}/`, root), { recursive: true });

const generate = async (clip) => {
  const audio = await client.textToSpeech.convert(voiceOf(clip).id, {
    text: clip.script,
    modelId: MODEL,
    outputFormat: OUTPUT_FORMAT,
    languageCode: "es",
  });
  const chunks = [];
  for await (const chunk of audio) chunks.push(chunk);
  const file = fileFor(clip);
  const path = new URL(`public${file}`, root);
  writeFileSync(path, Buffer.concat(chunks));
  if (clip.voice) normalizeLoudness(fileURLToPath(path));
  clipsForGame[clip.key] = file;
  saveManifest(); // after every clip, so an interrupted run loses nothing
};

// Two at a time, within the plan's concurrency limit.
let next = 0;
let done = 0;
let failed = 0;
const worker = async () => {
  while (next < todo.length) {
    const clip = todo[next++];
    try {
      await generate(clip);
      done++;
      process.stdout.write(`\r${done}/${todo.length} recorded`);
    } catch (error) {
      failed++;
      console.error(`\nFailed: ${clip.key.slice(0, 60)}… ${error?.message ?? error}`);
    }
  }
};
await Promise.all([worker(), worker()]);
console.log(`\nDone: ${done} recorded, ${failed} failed.`);
if (failed) process.exit(1);
