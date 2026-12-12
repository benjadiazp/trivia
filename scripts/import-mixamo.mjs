// The Mixamo family of the map's people (the map-models skill, "Mixamo"):
// Mixamo's motions, downloaded once, played by every person rigged with
// Mixamo's bone names.
//
//   node scripts/import-mixamo.mjs [--from <dir>]… [--root <dir>] [--work <dir>]
//        [--webp] [--ktx <path>] [--no-bake] [--clips-only] [--export] [id … | --all]
//
// 1. Motions: every FBX in <root>/clips (and in each --from folder, e.g.
//    ~/Downloads, named as the checklist says or by Mixamo's title: copied to
//    <root>/clips/<name>.fbx) becomes one GLB in Blender (mixamo.py clip),
//    and all of them one shared file, public/models/mixamo-clips-<hash>.glb:
//    the skeleton they were made on (in the scene's extras, with where each
//    clip sits in the texture the browser makes) and one animation per clip.
// 2. People: each id is rigged (mixamo.py rig): from <root>/rigged/<id>.fbx
//    if Mixamo rigged it (or a --from file with the id in its name), else in
//    Blender (autorig.py) from its static lod0. Cut to its three levels with
//    the skin, baked (blender-pbr.py, as an animated person), its clips
//    listed (walk, idle and the rest, the women's and the elders' own walk
//    and idle where there are), each walk's stride measured on its own legs,
//    then imported (import-models.mjs: WebP and KTX2 sets, models.json).
//    The static levels are kept in <work>/models-static/<id>.
// --export writes <root>/upload/<id>.fbx for Mixamo's auto-rigger instead;
// --unrig <id>… puts people back to their static levels.
//
// Rerunnable: only ids asked for are touched; a person without a rig stays
// static. Default root: the main checkout's .mixamo/ (the browser's upload
// tool only takes files inside the project); work: ~/trivia-research-cache/scratchpad.
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { prune } from "@gltf-transform/functions";
import { Matrix4 } from "three";
import { boneKey, framesOf, strideOf } from "../src/app/estudio/mapa/mixamo.ts";
import { rigOf } from "./models/mixamo-rig.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const BLENDER = "/Applications/Blender.app/Contents/MacOS/Blender";
const FPS = 30;

const argv = process.argv.slice(2);
const opt = (k) => {
  const i = argv.indexOf(k);
  return i >= 0 ? argv[i + 1] : undefined;
};
const opts = (k) => argv.flatMap((a, i) => (a === k ? [argv[i + 1]] : []));
const expand = (p) => p?.replace(/^~(?=$|\/)/, homedir());
// Worktrees share the main checkout's .mixamo/ (git's common directory).
const mainCheckout = () => {
  try {
    return dirname(execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: REPO, encoding: "utf8" }).trim());
  } catch {
    return REPO;
  }
};
const ROOT = expand(opt("--root")) ?? join(mainCheckout(), ".mixamo");
const WORK = expand(opt("--work")) ?? join(homedir(), "trivia-research-cache/scratchpad");
const FROM = opts("--from").map(expand);
const valued = new Set(["--root", "--work", "--from", "--ktx"]);
const ids0 = argv.filter((a, i) => !a.startsWith("--") && !valued.has(argv[i - 1]));

const models = JSON.parse(readFileSync(join(REPO, "src/data/models.json"), "utf8"));
// The people (52 when this was written): humans of a person's size without
// Meshy's animation, or already of this family.
// Left static by --all: their rig looked wrong (the Philistine's loose
// striped cloth and gear tangle with the legs; Silas's cloak flaps apart in
// the walk). --unrig puts one back.
const STATIC = new Set(["soldier-philistine", "silas"]);
// Clips left out for some people: kneeling tears them (an arm or a leg
// flung out: the skeleton fitted badly to a bare arm or a short tunic).
const KNEELING = ["pray", "kneel", "dig", "plant", "milk", "sit", "work", "pull"];
const SKIP = { faraon: KNEELING, adan: KNEELING, david: KNEELING };
const PEOPLE = Object.entries(models)
  .filter(([id, m]) => (!m.anim || m.anim.family === "mixamo") && m.kind === "prop" && m.meters[1] > 1 && m.meters[1] < 2.2 && Math.max(m.meters[0], m.meters[2]) < 1.3)
  .filter(([id]) => !/^(donkey|sheep|goat|camel|ox|horse|deer|lion|bear|zebra|giraffe|ostrich|tent|shrub|papyrus|grapevine|acacia|tamarisk)/.test(id))
  .filter(([id]) => !STATIC.has(id))
  .map(([id]) => id);
// Who walks and stands as a woman, or as an old man (their own clips, when downloaded).
const WOMEN = new Set(["sara", "rebeca", "raquel", "miriam", "rahab", "maria", "ester", "eva", "roman-woman", "egyptian-woman"]);
// None for now: walk-old covers 0.46 m a step in 1.27 s, and the map's people
// cross ground at a normal pace, so its legs would whirl at the gait's cap
// (animation.ts gaitOf) with the feet sliding. Its clip stays for stories.
const ELDERS = new Set([]);

// Mixamo's titles (and the checklist's names) to the clip names.
// Clips that walk: kept in place (the map moves the copy) and given a stride.
const isWalk = (name) => /(^|-)walk/.test(name);
const CLIPS = ["walk", "walk-female", "walk-old", "idle", "idle-female", "talk", "pray", "sit", "point", "carry", "bow", "look", "work", "dig", "plant", "water", "pick-fruit", "milk", "kneel", "carry-walk", "pull"];
const TITLES = {
  walking: "walk", "female walk": "walk-female", "old man walk": "walk-old", "breathing idle": "idle", "standing idle": "idle-female",
  talking: "talk", praying: "pray", "sitting idle": "sit", pointing: "point", carrying: "carry", "box idle": "carry",
  bowing: "bow", "quick formal bow": "bow", "looking around": "look", "picking up": "work", digging: "dig", "planting a plant": "dig", "pick fruit": "dig",
};
const plain = (f) => basename(f, ".fbx").toLowerCase().replace(/\s*\(\d+\)$/, "").replace(/[_]+/g, " ").trim();
const clipName = (f) => {
  const p = plain(f);
  return CLIPS.includes(p.replace(/ /g, "-")) ? p.replace(/ /g, "-") : TITLES[p];
};
// A rigged download named with a person's id somewhere in it (the longest id wins: jose-carpintero over jose).
const personOf = (f) => {
  const p = `-${plain(f).replace(/[^a-z0-9]+/g, "-")}-`;
  return PEOPLE.filter((id) => p.includes(`-${id}-`)).sort((a, b) => b.length - a.length)[0];
};

const newer = (a, b) => !existsSync(b) || statSync(a).mtimeMs > statSync(b).mtimeMs;
const blender = (script, cfg, keep) => {
  const r = spawnSync(BLENDER, ["-b", "--factory-startup", "-P", join(REPO, "scripts/models", script), "--", JSON.stringify(cfg)], { encoding: "utf8", maxBuffer: 64 << 20 });
  const lines = (r.stdout + r.stderr).split("\n");
  const shown = lines.filter((l) => keep.test(l));
  if (r.status !== 0 && !shown.some((l) => /^(STATS|CLIP|EXPORT|PBR)/.test(l))) {
    console.error(lines.filter((l) => /Error|Traceback|line \d/.test(l)).slice(-8).join("\n"));
    return null;
  }
  return shown;
};

for (const d of ["clips", "rigged", "upload"]) mkdirSync(join(ROOT, d), { recursive: true });

// --- Export for Mixamo's auto-rigger ------------------------------------------------
if (argv.includes("--export")) {
  for (const id of argv.includes("--all") ? PEOPLE : ids0) {
    const src = existsSync(join(WORK, "models-static", id, "lod0.glb")) ? join(WORK, "models-static", id, "lod0.glb") : join(WORK, "models", id, "lod0.glb");
    const out = blender("mixamo.py", { mode: "export", src, out: join(ROOT, "upload", `${id}.fbx`) }, /^EXPORT/);
    console.log(id, out?.[0] ?? "failed");
  }
  process.exit(0);
}

// --- Back to static (a rig that looks wrong) ------------------------------------------
if (argv.includes("--unrig")) {
  const manifestPath = join(WORK, "models", "manifest.json");
  const man = JSON.parse(readFileSync(manifestPath, "utf8"));
  const back = [];
  for (const id of ids0) {
    const keep = join(WORK, "models-static", id);
    if (!existsSync(join(keep, "stats.json"))) {
      console.error(`${id}: no static copy in ${keep}`);
      continue;
    }
    const dir = join(WORK, "models", id);
    // The rigged levels and their bake go whole: the static folder comes back as it was.
    rmSync(dir, { recursive: true, force: true });
    cpSync(keep, dir, { recursive: true });
    const s = JSON.parse(readFileSync(join(keep, "stats.json"), "utf8"));
    const e = man.find((e) => e.id === id);
    if (e) Object.assign(e, { meters: s.meters, tris: s.tris, bytes: s.bytes });
    back.push(id);
  }
  writeFileSync(manifestPath, JSON.stringify(man, null, 1));
  const pass = [argv.includes("--webp") ? "--webp" : null, opt("--ktx") ? ["--ktx", expand(opt("--ktx"))] : null].flat().filter(Boolean);
  if (back.length) spawnSync("node", [join(REPO, "scripts/import-models.mjs"), join(WORK, "models"), ...pass, ...back], { cwd: REPO, stdio: "inherit" });
  process.exit(0);
}

// --- Files from --from folders --------------------------------------------------------
for (const dir of FROM) {
  for (const f of readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".fbx"))) {
    const clip = clipName(f);
    const person = clip ? null : personOf(f);
    const to = clip ? join(ROOT, "clips", `${clip}.fbx`) : person ? join(ROOT, "rigged", `${person}.fbx`) : null;
    if (to && newer(join(dir, f), to)) {
      copyFileSync(join(dir, f), to);
      console.log(`${f} → ${to}`);
    }
  }
}

// --- 1. The shared motions -----------------------------------------------------------
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const clipWork = join(WORK, "mixamo", "clips");
mkdirSync(clipWork, { recursive: true });
// Mixamo's Farming Pack (unzipped in clips/farming/): the countryside's work.
const FARMING = {
  "plant a plant": "plant", watering: "water", "pick fruit": "pick-fruit", "cow milking": "milk",
  "kneeling idle": "kneel", "holding walk": "carry-walk", "pull plant": "pull",
};
const farm = join(ROOT, "clips", "farming");
const clipFiles = [
  ...readdirSync(join(ROOT, "clips"))
    .filter((f) => f.endsWith(".fbx") && clipName(f))
    .map((f) => ({ name: clipName(f), fbx: join(ROOT, "clips", f) })),
  ...(existsSync(farm) ? readdirSync(farm) : [])
    .filter((f) => FARMING[basename(f, ".fbx").toLowerCase()])
    .map((f) => ({ name: FARMING[basename(f, ".fbx").toLowerCase()], fbx: join(farm, f) })),
]
  .filter((c, i, all) => all.findIndex((d) => d.name === c.name) === i)
  .map((c) => ({ ...c, glb: join(clipWork, `${c.name}.glb`) }))
  .sort((a, b) => (CLIPS.indexOf(a.name) + 1 || 99) - (CLIPS.indexOf(b.name) + 1 || 99) || a.name.localeCompare(b.name));
for (const c of clipFiles) {
  if (!newer(c.fbx, c.glb) && newer(join(REPO, "scripts/models/mixamo.py"), c.glb) === false) continue;
  const out = blender("mixamo.py", { mode: "clip", src: c.fbx, name: c.name, out: c.glb, inPlace: isWalk(c.name) }, /^(CLIP|NOCLIP)/);
  console.log(out?.join(" ") ?? `${c.name}: failed`);
}
const ready = clipFiles.filter((c) => existsSync(c.glb));
if (!ready.some((c) => c.name === "walk")) {
  console.error(`No walk.fbx in ${join(ROOT, "clips")}: the people need at least a walk (and an idle).`);
  process.exit(1);
}
const clipSet = await buildClips(ready);
console.log(`Motions: ${Object.keys(clipSet.layout).join(", ")} → ${clipSet.file}`);
if (argv.includes("--clips-only")) process.exit(0);

// --- 2. The people -------------------------------------------------------------------
const ids = argv.includes("--all") ? PEOPLE : ids0;
const manifestPath = join(WORK, "models", "manifest.json");
const done = [];
for (const id of ids) {
  const have = models[id];
  if (!have) {
    console.error(`${id}: not in models.json`);
    continue;
  }
  const dir = join(WORK, "models", id);
  const keep = join(WORK, "models-static", id);
  // The static levels, kept aside once (the rig replaces them in models/<id>).
  if (!existsSync(join(keep, "lod0.glb"))) {
    if (have.anim) {
      console.error(`${id}: already animated and no static copy in ${keep}`);
      continue;
    }
    cpSync(dir, keep, { recursive: true });
  }
  const fbx = join(ROOT, "rigged", `${id}.fbx`);
  const rigCfg = {
    mode: "rig", id, out: dir, static: join(keep, "lod0.glb"), size: ["height", have.meters[1]],
    // Levels as the static model had them, so the map's budgets hold.
    lodTris: have.tris.map((t) => Math.max(t, 300)), texSizes: [1024, 512, 256],
    ...(existsSync(fbx) ? { src: fbx } : { autorig: true }),
  };
  const out = blender("mixamo.py", rigCfg, /^(STATS|AUTORIG|ROBE|UNWEIGHTED|ENVELOPE|DRAPE|PLINTH|NORMALISE|COLOUR|PROP)/);
  console.log(id, existsSync(fbx) ? "(Mixamo's rig)" : "(rigged in Blender)", "\n  " + (out?.join("\n  ") ?? "failed"));
  if (!out?.some((l) => l.startsWith("STATS"))) continue;
  const stats = JSON.parse(readFileSync(join(dir, "stats.json"), "utf8"));
  const bones = JSON.parse(readFileSync(join(dir, "rig.json"), "utf8")).bones;
  if (!argv.includes("--no-bake")) {
    const pbr = blender(
      "blender-pbr.py",
      { dir, sizes: [1024, 512, 0], metal: false, stone: false, animated: true, sources: [join(WORK, "dl", `${id}-pbr`, "model/meshy.glb"), join(WORK, "dl", id, "model/meshy.glb")] },
      /^(PBR|NOALBEDO)/
    );
    console.log("  " + (pbr?.[0] ?? "bake failed"));
  }
  // Its clips: every motion under its own name; walk and idle its own kind's.
  const person = rigOf(await io.read(join(dir, "lod0.glb")), id);
  const pick = (base) => {
    const own = WOMEN.has(id) ? `${base}-female` : ELDERS.has(id) ? `${base}-old` : null;
    return own && clipSet.layout[own] ? own : clipSet.layout[base] ? base : null;
  };
  const clips = {};
  for (const [name, c] of Object.entries(clipSet.layout)) if (!SKIP[id]?.includes(name)) clips[name] = entry(name, c);
  for (const base of ["walk", "idle"]) {
    const from = pick(base);
    if (from) clips[base] = entry(from, clipSet.layout[from]);
  }
  function entry(name, c) {
    const stride = isWalk(name) ? +strideOf(person, clipSet, name).toFixed(4) : 0;
    return { start: c.start, frames: c.frames, seconds: c.seconds, stride, ...(c.once ? { once: true } : {}) };
  }
  if (!clips.idle) clips.idle = clips.walk;
  writeFileSync(join(dir, "anim.json"), JSON.stringify({ family: "mixamo", file: clipSet.file, bones, fps: FPS, clips }, null, 1));
  console.log(`  walk: ${pick("walk")} (stride ${clips.walk.stride} m), idle: ${pick("idle") ?? "walk"}`);
  const man = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : [];
  let e = man.find((e) => e.id === id);
  if (!e) {
    e = { id, kind: have.kind, referenceFrom: have.referenceFrom ?? "" };
    man.push(e);
  }
  Object.assign(e, { meters: stats.meters, tris: stats.tris, bytes: stats.bytes });
  writeFileSync(manifestPath, JSON.stringify(man, null, 1));
  done.push(id);
}
if (done.length) {
  const pass = [argv.includes("--webp") ? "--webp" : null, opt("--ktx") ? ["--ktx", expand(opt("--ktx"))] : null].flat().filter(Boolean);
  const r = spawnSync("node", [join(REPO, "scripts/import-models.mjs"), join(WORK, "models"), ...pass, ...done], { cwd: REPO, stdio: "inherit" });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

/**
 * The clips' GLBs merged into one: the first one's skeleton, every clip an
 * animation of it (rotations, and the hips' place: the rest is each
 * skeleton's own), and in the scene's extras the skeleton as mixamo.ts takes
 * it and where each clip sits in the texture. Written as
 * public/models/mixamo-clips-<hash>.glb; older ones go.
 */
async function buildClips(list) {
  const base = await io.read(list[0].glb);
  const root = base.getRoot();
  const nodes = root.listNodes();
  const byKey = new Map(nodes.map((n) => [boneKey(n.getName()), n]));
  for (const a of root.listAnimations()) a.dispose();
  const buffer = root.listBuffers()[0];
  const layout = {};
  const tracks = {};
  let start = 0;
  for (const c of list) {
    const doc = await io.read(c.glb);
    const anim = base.createAnimation(c.name);
    const mine = [];
    let t0 = Infinity;
    let t1 = 0;
    for (const a of doc.getRoot().listAnimations())
      for (const ch of a.listChannels()) {
        const node = ch.getTargetNode();
        const path = ch.getTargetPath();
        const key = boneKey(node?.getName() ?? "");
        const target = byKey.get(key);
        if (!target || path === "scale" || path === "weights" || (path === "translation" && key !== "Hips")) continue;
        const s = ch.getSampler();
        const times = s.getInput().getArray().slice();
        const values = s.getOutput().getArray().slice();
        t0 = Math.min(t0, times[0]);
        t1 = Math.max(t1, times[times.length - 1]);
        const input = base.createAccessor().setType("SCALAR").setArray(times).setBuffer(buffer);
        const output = base.createAccessor().setType(path === "rotation" ? "VEC4" : "VEC3").setArray(values).setBuffer(buffer);
        const sampler = base.createAnimationSampler().setInput(input).setOutput(output).setInterpolation("LINEAR");
        anim.addSampler(sampler).addChannel(base.createAnimationChannel().setTargetNode(target).setTargetPath(path).setSampler(sampler));
        mine.push({ bone: target.getName(), path, times, values });
      }
    const seconds = +(t1 - t0).toFixed(4);
    const once = c.name.startsWith("fall");
    const frames = framesOf(seconds, FPS, once);
    layout[c.name] = { start, frames, seconds, from: +t0.toFixed(4), ...(once ? { once: true } : {}) };
    tracks[c.name] = mine;
    start += frames;
  }
  // The skeleton the clips were made on: every node named as a Mixamo bone.
  const bones = nodes.filter((n) => /^mixamorig/i.test(n.getName()));
  const names = bones.map((n) => n.getName());
  const parents = bones.map((n) => bones.indexOf(n.getParentNode()));
  const rest = bones.map((n) => [...n.getTranslation(), ...n.getRotation(), ...n.getScale()].map((x) => +x.toFixed(6)));
  const rootParent = bones[parents.indexOf(-1)]?.getParentNode();
  const baseMatrix = rootParent ? Array.from(rootParent.getWorldMatrix()).map((x) => +x.toFixed(7)) : new Matrix4().toArray();
  const skeleton = { names, parents, rest, base: baseMatrix };
  root.listScenes()[0].setExtras({ mixamo: { fps: FPS, skeleton, layout } });
  await base.transform(prune({ keepLeaves: true }));
  const bytes = await io.writeBinary(base);
  const hash = createHash("sha1").update(bytes).digest("hex").slice(0, 12);
  const name = `mixamo-clips-${hash}.glb`;
  const outDir = join(REPO, "public/models");
  writeFileSync(join(outDir, name), bytes);
  for (const f of readdirSync(outDir)) if (f.startsWith("mixamo-clips-") && f !== name) unlinkSync(join(outDir, f));
  return { file: `/models/${name}`, fps: FPS, skeleton, layout, tracks, bytes: bytes.length };
}
