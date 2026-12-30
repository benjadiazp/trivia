// Asks the outside reviewer (Codex, scripts/codex.mjs) what recordings sound like.
//   node scripts/review/hear.mjs --out <dir> clip.mp3 ...
// Its video tool opens only MP4 and WebM, so a test Chrome plays the clips one
// after another into a WebM whose picture is a letter and a clock: as long as
// they last (90 s in all at most). It is told no names, so put a sound whose
// content you know among them: if that one comes back wrong, so may the rest.
// What it reports is a lead, not a fact (plans/estudio/outside-review.md,
// "Sound"). The files are uploaded to OpenAI: only the app's own.
import { randomBytes } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { guard } from "../bench-map/guard.mjs";
import { launchChrome, openPage, sleep } from "../bench-map/chrome.mjs";
import { runCodex } from "../codex.mjs";

const args = process.argv.slice(2);
const at = args.indexOf("--out");
const out = at < 0 ? null : args.splice(at, 2)[1];
if (!out || !args.length || args.length > 26) {
  console.log("node scripts/review/hear.mjs --out <dir> clip.mp3 ...");
  process.exit(2);
}
mkdirSync(out, { recursive: true });
const letter = (i) => String.fromCharCode(65 + i);

/** In the page: the clips played one after another, recorded with a picture that says which. */
const record = async (count, longest) => {
  const c = new AudioContext();
  await Promise.race([c.resume(), new Promise((r) => setTimeout(r, 3000))]);
  if (c.state !== "running") throw new Error("the browser plays no sound");
  const buffers = [];
  for (let i = 0; i < count; i++) buffers.push(await c.decodeAudioData(await (await fetch(`/${i}`)).arrayBuffer()));
  const all = buffers.reduce((s, b) => s + b.duration + 1.2, 1);
  if (all > longest) throw new Error(`${Math.round(all)} s of sound: at most ${longest} in one ask`);
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 360;
  const g = canvas.getContext("2d");
  const to = c.createMediaStreamDestination();
  const start = c.currentTime;
  let next = start + 1;
  const marks = buffers.map((b) => {
    const node = c.createBufferSource();
    node.buffer = b;
    node.connect(to);
    node.start(next);
    const mark = [next - start, next - start + b.duration];
    next += b.duration + 1.2;
    return mark;
  });
  const recorder = new MediaRecorder(new MediaStream([...canvas.captureStream(10).getVideoTracks(), ...to.stream.getAudioTracks()]), { mimeType: "video/webm;codecs=vp8,opus", audioBitsPerSecond: 128000, videoBitsPerSecond: 200000 });
  const parts = [];
  recorder.ondataavailable = (e) => parts.push(e.data);
  recorder.start(1000);
  while (c.currentTime < next) {
    const t = c.currentTime - start;
    const i = marks.findIndex(([a, b]) => t >= a && t < b);
    g.fillStyle = "#123";
    g.fillRect(0, 0, 640, 360);
    g.fillStyle = "#fff";
    g.font = "90px sans-serif";
    g.fillText(i < 0 ? "-" : `Part ${String.fromCharCode(65 + i)}`, 180, 170);
    g.font = "40px sans-serif";
    g.fillText(`${t.toFixed(1)} s`, 250, 260);
    await new Promise((r) => setTimeout(r, 90));
  }
  await new Promise((r) => {
    recorder.onstop = r;
    recorder.stop();
  });
  const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
  let text = "";
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(text);
};

await guard(["--force"]);
const server = createServer((q, r) => {
  const file = args[Number(q.url.slice(1))];
  if (q.url === "/") return r.setHeader("content-type", "text/html").end("<title>clips</title>");
  if (!file) return r.writeHead(404).end();
  r.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const chrome = await launchChrome({ port: 9900 + (process.pid % 90), width: 640, height: 360 });
const late = setTimeout(() => void chrome.stop().then(() => process.exit(3)), 180000);
const clip = join(out, "hear.webm");
try {
  const page = await openPage(chrome, 640, 360, {});
  await page.send("Page.navigate", { url: `http://localhost:${server.address().port}/` });
  await sleep(1500);
  // A browser starts no sound before a click.
  for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: 300, y: 200, button: "left", clickCount: 1 });
  writeFileSync(clip, Buffer.from(await page.eval(`(${record})(${args.length}, 95)`), "base64"));
} finally {
  clearTimeout(late);
  await chrome.stop();
  server.close();
}

const text = { type: "string" };
const SCHEMA = { type: "object", additionalProperties: false, required: ["could_hear", "why", "parts"], properties: { could_hear: { type: "boolean" }, why: text, parts: { type: "array", items: { type: "object", additionalProperties: false, required: ["part", "heard", "speech", "faults"], properties: { part: text, heard: text, speech: text, faults: text } } } } };
const PROMPT = `clip.webm in this folder is a video whose picture is only a letter and a clock: what matters is its sound track, ${args.length} separate recordings (parts A to ${letter(args.length - 1)}) from an app. Open it with your video tools and ask for its audio. For each part: what is heard, in at most 40 words, and what place or event it sounds like, how strong or gentle; if there is speech, its exact words in its own language, every number as pronounced (else an empty string); and faults with their second: a cut-off word, a wrong or odd pronunciation, music, modern sounds, clear words where only a murmur would do, distortion (else an empty string). If your tools do not let you hear the sound, set could_hear to false, say why, and leave the list empty: never guess. Use only this folder.`;
// Outside every repository, as ask.mjs does.
const folder = join("C:/Users/Public/clip-review", randomBytes(4).toString("hex"));
mkdirSync(folder, { recursive: true });
try {
  copyFileSync(clip, join(folder, "clip.webm"));
  writeFileSync(join(folder, "schema.json"), JSON.stringify(SCHEMA));
  const r = await runCodex({ folder, prompt: PROMPT, schema: join(folder, "schema.json"), answer: join(folder, "answer.json"), timeoutMs: 420000 });
  writeFileSync(join(out, "hear.events.jsonl"), r.events.replace(/"data\\?":\\?"[A-Za-z0-9+/=]{200,}/g, '"data":"(cut)'));
  const answer = JSON.parse(readFileSync(join(folder, "answer.json"), "utf8"));
  const parts = answer.parts.map((p, i) => ({ file: args[i], ...p }));
  writeFileSync(join(out, "hear.json"), JSON.stringify({ ...answer, parts }, null, 1));
  if (!answer.could_hear) console.log(`it could not hear: ${answer.why}`);
  for (const p of parts) console.log(`${p.part} ${p.file}\n   ${p.heard}${p.speech ? `\n   «${p.speech}»` : ""}${p.faults ? `\n   FAULTS: ${p.faults}` : ""}`);
} finally {
  rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(0);
