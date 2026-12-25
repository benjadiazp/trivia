// Asks the outside reviewer (Codex, scripts/codex.mjs) about recorded clips.
//   node scripts/review/ask.mjs --out <dir> [--mode blind|text|both] [--times 1] [--most 20] clip.mp4 ...
// blind: what looks wrong, and when, told nothing of the scene (the clip still
// shows the card's own words). text: whether the clip shows what it should: the
// step's text, or a clip's `expect`, kept beside it by record.mjs.
// Each ask gets a new folder outside every repository, with a random name and
// only the clip, the answer's form and (text) the step's words. Answers and
// the events (without the pictures) are kept in --out as <clip>.<mode>.<n>.json
// and .events.jsonl; one already there is not asked again. `looked` in the
// answer is what it really read: a clip seen at 2 frames a second is not
// cleared of a flicker. A usage limit stops the run. Every finding is a lead to check, not a
// fact: plans/estudio/outside-review.md says what it is good and bad at.
import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { runCodex } from "../codex.mjs";

const args = process.argv.slice(2);
const take = (name, fallback) => (args.includes(name) ? args.splice(args.indexOf(name), 2)[1] : fallback);
const out = take("--out", null);
const mode = take("--mode", "both");
const times = Number(take("--times", 1));
// Each ask is ~165-195k tokens in, and nothing says beforehand that the plan's
// allowance is about to end: some 55 of them once used up a window that the
// owner's other work shares (2026-12-24). So a run has its own end.
const most = Number(take("--most", 20));
if (!out || !args.length) {
  console.log("node scripts/review/ask.mjs --out <dir> [--mode blind|text|both] [--times 1] [--most 20] clip.mp4 ...");
  process.exit(2);
}

// Not under the user's own folder: the working folder's path is sent along.
// The clip itself is uploaded to OpenAI by its video tool.
const WORK = "C:/Users/Public/clip-review";

const ABOUT = `clip.mp4 in this folder is a screen recording of an app: a 3D map that plays short staged scenes seen by a film camera, with a text card in Spanish on the left. Watch the video itself with your video tools, all of it, in frames at least 480 pixels wide (720p for small things). The black clock at the top right counts the seconds since the scene was opened: give every time as that clock reads. First look at the whole clip, then ask for more frames a second around cuts, fast changes and anything you are unsure of.
Do not judge smoothness, dropped or repeated frames, or compression: the recorder adds those. The card, the clock and hard cuts between camera shots are intended. The recording may stop in the middle of an action.
Do not invent faults. Some clips are fine, and "ok" with an empty list is a good answer. Report only what you saw in frames you looked at, and say how sure you are. Use only this folder; run no program that reads other files.`;
const PROMPTS = {
  blind: `${ABOUT}
Question: what looks wrong in this clip, and when? Wrong means a viewer would take it for a bug or a mistake: things missing, appearing or vanishing without cause, floating, sunk or passing through each other, broken shapes, surfaces or light, a camera that hides what matters, a scene that does not match its card.
Work in two passes. First the events: what changes, appears, vanishes or jumps, and when. Then the pictures: for every camera shot take one or two frames at 1280x720 and go over each part by itself: the sky, the farthest land and the horizon, the nearer ground, the water and its edge, every place where a body or a thing meets ground, water or another body, clothes and limbs, texts and buttons. Something that stays wrong for the whole shot is a finding just as much as something that jumps.`,
  text: `${ABOUT}
expected.txt holds what the scene is meant to show, in Spanish. Question: does the clip show what this text says, in its order? As findings, list each thing the text says that is missing, cannot be seen, comes in the wrong order or is contradicted by the picture, and when. What the text tells only as background (a date, a reason, a spoken line) need not be seen.`,
};
const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["clip_seconds", "what_happens", "verdict", "findings"],
  properties: {
    clip_seconds: { type: "number" },
    what_happens: { type: "string", description: "What is seen, in order, with times, in at most 120 words" },
    verdict: { type: "string", enum: ["ok", "minor_problems", "wrong"] },
    findings: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["from_s", "to_s", "seen", "why_wrong", "sure"],
        properties: {
          from_s: { type: "number" },
          to_s: { type: "number" },
          seen: { type: "string" },
          why_wrong: { type: "string" },
          sure: { type: "string", enum: ["low", "medium", "high"] },
        },
      },
    },
  },
};

const expected = (clip) => JSON.parse(readFileSync(clip.replace(/mp4$/, "json"), "utf8")).expect;

/** What it read of the clip: each look's range, frames a second and size. */
const looks = (events) =>
  events
    .filter((e) => e.type === "item.completed" && e.item.tool === "video_understanding.video_view")
    .map(({ item: { arguments: a, error } }) => `${a.start ?? 0}-${a.end ?? "end"} s at ${a.fps ?? "?"}/s, ${a.resolution?.width ? `${a.resolution.width}x${a.resolution.height}` : (a.resolution ?? "?")}${a.crop ? " cropped" : ""}${error ? " FAILED" : ""}`);

mkdirSync(out, { recursive: true });
const total = { calls: 0, input: 0, cached: 0, output: 0 };
ask: for (let n = 1; n <= times; n++)
  for (const clip of args)
    for (const m of mode === "both" ? ["blind", "text"] : [mode]) {
      const name = join(out, `${basename(clip, ".mp4")}.${m}.${n}`);
      if (existsSync(`${name}.json`)) continue;
      const text = m === "text" ? expected(clip) : null;
      if (m === "text" && !text) continue;
      if (total.calls >= most) {
        console.log(`stopped at --most ${most}: run it again for the rest`);
        break ask;
      }
      const folder = join(WORK, randomBytes(4).toString("hex"));
      mkdirSync(folder, { recursive: true });
      try {
        copyFileSync(clip, join(folder, "clip.mp4"));
        writeFileSync(join(folder, "schema.json"), JSON.stringify(SCHEMA));
        if (text) writeFileSync(join(folder, "expected.txt"), text);
        const t0 = Date.now();
        const r = await runCodex({ folder, prompt: PROMPTS[m], schema: join(folder, "schema.json"), answer: join(folder, "answer.json") });
        writeFileSync(`${name}.events.jsonl`, r.events.replace(/"data":"[A-Za-z0-9+/=]{200,}"/g, '"data":"(picture)"'));
        const events = r.events.split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l));
        const spent = events.filter((e) => e.type === "turn.completed").at(-1)?.usage ?? {};
        total.calls++;
        total.input += spent.input_tokens ?? 0;
        total.cached += spent.cached_input_tokens ?? 0;
        total.output += spent.output_tokens ?? 0;
        // Anything else it ran, to see that it stayed in its folder.
        const ran = events.filter((e) => e.type === "item.completed" && !["agent_message", "reasoning", "tool_call"].includes(e.item.type) && !e.item.tool?.startsWith("video_understanding.")).map((e) => e.item.command ?? `${e.item.type} ${e.item.server ?? ""} ${e.item.tool ?? ""}`);
        if (!existsSync(join(folder, "answer.json"))) {
          console.log(`${name}: NO ANSWER (code ${r.code}) ${r.stderr.slice(-300)} ${r.events.slice(-300)}`);
          if (/usage limit|rate limit|quota/i.test(r.events + r.stderr)) {
            console.log("a usage limit: stopped");
            process.exitCode = 1;
            break ask;
          }
          continue;
        }
        const answer = JSON.parse(readFileSync(join(folder, "answer.json"), "utf8"));
        writeFileSync(`${name}.json`, JSON.stringify({ ...answer, looked: looks(events), usage: spent, ran }, null, 1));
        console.log(`${name}: ${answer.verdict}, ${Math.round((Date.now() - t0) / 1000)} s, ${spent.input_tokens} in (${spent.cached_input_tokens} cached) ${spent.output_tokens} out, ${looks(events).length} looks${ran.length ? `, ALSO RAN ${ran.join(" | ")}` : ""}`);
        for (const f of answer.findings) console.log(`   ${f.from_s}-${f.to_s} s [${f.sure}] ${f.seen} | ${f.why_wrong}`);
      } finally {
        rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      }
    }
console.log(`spent: ${total.calls} calls, ${total.input} tokens in (${total.cached} cached), ${total.output} out`);
