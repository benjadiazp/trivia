// Keeps the map's benchmarks from swamping the machine (several agents bench
// on it): one bench at a time machine-wide (a lock), no Chrome or server
// left running after a run however it ends, orphans of crashed runs cleared,
// and a ceiling on the load a run may start under.
import { execSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { LIMITS, LOAD_MEASURE, WINDOWS, machineLoad, startTimes } from "./machine.mjs";

export function serveBuild(port) {
  // The build is a static export (out/), served as Cloudflare serves it:
  // wrangler dev with the same headers and Worker (wrangler.jsonc). Run
  // directly, not through npx: killing npx left the server running. Never
  // the .env (the ElevenLabs key) as a Worker binding.
  return track(
    spawn(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "dev", "--port", String(port)], {
      stdio: "ignore",
      env: { ...process.env, CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: "false" },
    })
  );
}

const LOCK = join(tmpdir(), "trivia-bench.lock");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
};
// Whether the process that wrote its number down at `since` (ms) still runs.
// Windows soon gives a dead process's number to a new one, and a dead owner
// would then hold the lock for ever: a process younger than the note is
// another one. Asked at most every 30 s (it takes half a second); no answer
// counts as running, so a live run's lock is never broken.
const known = new Map();
const stillRuns = (pid, since) => {
  if (!alive(pid)) return false;
  if (!WINDOWS || pid === process.pid || !since) return true;
  const key = `${pid} ${since}`;
  const last = known.get(key);
  if (last && Date.now() - last.at < 30000) return last.runs;
  const started = startTimes([pid]);
  const runs = !started || (started.has(pid) && started.get(pid) <= since + 1000);
  known.set(key, { at: Date.now(), runs });
  return runs;
};

// --- Children: every process a run starts, killed with it -------------------
const children = new Set();
/**
 * Tracks a child process (Chrome, the wrangler dev server): killed, with its
 * own children, when this process ends. `profile`: its temporary profile.
 */
export function track(proc, profile = null) {
  children.add(proc);
  proc.once("exit", () => {
    children.delete(proc);
    note();
  });
  if (profile) profiles.add(profile);
  note(proc);
  return proc;
}

// On Windows a process killed from outside runs none of its own clean-up, and
// what it started doesn't pass to a parent of the system's, as on the Mac, so
// nothing would tell an orphan from another agent's Chrome. Each run writes
// down what it starts; the next run clears what a dead run wrote (clearOrphans).
const RECORDS = join(tmpdir(), "trivia-bench.children");
const profiles = new Set();
const started = new Map();
let record = null;
function note(proc = null) {
  if (!WINDOWS) return;
  if (proc?.pid) started.set(proc, Date.now());
  for (const p of started.keys()) if (!children.has(p)) started.delete(p);
  try {
    if (!started.size && !profiles.size) {
      if (record) rmSync(record, { force: true });
      record = null;
      return;
    }
    mkdirSync(RECORDS, { recursive: true });
    record ??= join(RECORDS, `${Date.now()}-${process.pid}.json`);
    writeFileSync(record, JSON.stringify({ children: [...started].map(([p, at]) => ({ pid: p.pid, at })), profiles: [...profiles] }));
  } catch (e) {
    console.log(`could not write down what this run started (${e.message}): if it crashes, its Chrome or server may be left`);
  }
}
/** Deletes a stopped Chrome's temporary profile. Windows holds its files a moment longer: tried for about 3 s, then left to the next run. */
export function dropProfile(dir) {
  try {
    rmSync(dir, { recursive: true, force: true, ...(WINDOWS ? { maxRetries: 7, retryDelay: 100 } : {}) });
    profiles.delete(dir);
  } catch {}
  note();
}
/** Kills a process and everything it started (Chrome's helpers). */
export function killTree(pid, signal = "SIGTERM") {
  // Windows has no pgrep: taskkill ends the whole tree itself.
  if (process.platform === "win32") {
    try {
      execSync(`taskkill /pid ${pid} /T /F`, { stdio: "ignore" });
    } catch {}
    return;
  }
  try {
    const kids = execSync(`pgrep -P ${pid}`, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
      .split("\n")
      .filter(Boolean)
      .map(Number);
    for (const k of kids) killTree(k, signal);
  } catch {}
  try {
    process.kill(pid, signal);
  } catch {}
}
const killChildren = () => {
  for (const p of children) if (p.exitCode === null && p.pid) killTree(p.pid, "SIGKILL");
  children.clear();
  if (WINDOWS) {
    for (const dir of profiles) dropProfile(dir);
    note();
  }
};

// --- The lock ---------------------------------------------------------------
// Waiters queue for it in order (a ticket file each, named by the time it was
// taken), so a run that keeps polling can't win over one that came first. A
// long run hands it on between scenarios once it has held it --hold-minutes
// (10) and someone is waiting, then queues again at the back.
const QUEUE = join(tmpdir(), "trivia-bench.queue");
let held = false;
let heldSince = 0;
let ticket = null;
let lockCommand = "";
const dropTicket = () => {
  if (ticket) rmSync(ticket, { force: true });
  ticket = null;
};
const release = () => {
  dropTicket();
  if (!held) return;
  held = false;
  try {
    if (JSON.parse(readFileSync(join(LOCK, "owner.json"), "utf8")).pid === process.pid) rmSync(LOCK, { recursive: true, force: true });
  } catch {}
};
let installed = false;
const install = () => {
  if (installed) return;
  installed = true;
  process.on("exit", () => {
    killChildren();
    release();
  });
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"])
    process.on(sig, () => {
      killChildren();
      release();
      process.exit(sig === "SIGINT" ? 130 : 143);
    });
  for (const ev of ["uncaughtException", "unhandledRejection"])
    process.on(ev, (e) => {
      console.error(e);
      killChildren();
      release();
      process.exit(1);
    });
};

/** The live tickets in order (a dead waiter's ticket is deleted). */
function queue() {
  let names = [];
  try {
    names = readdirSync(QUEUE).filter((n) => n.endsWith(".json")).sort();
  } catch {}
  return names.filter((n) => {
    const pid = Number(n.split("-")[1].replace(".json", ""));
    if (pid && stillRuns(pid, Number(n.split("-")[0]))) return true;
    rmSync(join(QUEUE, n), { force: true });
    return false;
  });
}

const ownerText = () => JSON.stringify({ pid: process.pid, start: new Date().toISOString(), command: lockCommand });

const lockAge = () => {
  try {
    return Date.now() - statSync(LOCK).mtimeMs;
  } catch {
    return 0;
  }
};

async function waitTurn() {
  mkdirSync(QUEUE, { recursive: true });
  // Zero-padded milliseconds, then the pid: names sort in the order taken.
  const mine = `${String(Date.now()).padStart(15, "0")}-${process.pid}.json`;
  ticket = join(QUEUE, mine);
  writeFileSync(ticket, ownerText());
  let said = 0;
  for (;;) {
    const q = queue();
    const place = q.indexOf(mine);
    if (place < 0) writeFileSync(ticket, ownerText()); // deleted by someone: put it back where it was
    if (place <= 0) {
      try {
        mkdirSync(LOCK);
        writeFileSync(join(LOCK, "owner.json"), ownerText());
        held = true;
        heldSince = Date.now();
        dropTicket();
        process.env.BENCH_LOCK_PID = String(process.pid);
        return;
      } catch (e) {
        // On Windows a lock being deleted this moment refuses in other words.
        if (e.code !== "EEXIST" && !(WINDOWS && ["EPERM", "EACCES", "EBUSY"].includes(e.code))) throw e;
      }
    }
    let owner = null;
    try {
      owner = JSON.parse(readFileSync(join(LOCK, "owner.json"), "utf8"));
    } catch {}
    // A lock without its owner file yet is being taken: wait. One whose owner is gone is broken.
    // (On Windows only the first in the queue clears it: a second one could
    // delete the lock the first has just taken. And a lock with no owner file
    // for 30 s is broken too: its owner died in between.)
    if (WINDOWS && place <= 0 && !owner && lockAge() > 30000) {
      console.log("bench lock: left without an owner; clearing it");
      rmSync(LOCK, { recursive: true, force: true, maxRetries: 5 });
      continue;
    }
    if (owner && (!WINDOWS || place <= 0) && !stillRuns(owner.pid, Date.parse(owner.start))) {
      console.log(`bench lock: its owner ${owner.pid} (${owner.command}) is gone; clearing it`);
      rmSync(LOCK, { recursive: true, force: true });
      continue;
    }
    if (Date.now() - said > 30000) {
      said = Date.now();
      console.log(`bench lock held by ${owner ? `pid ${owner.pid} since ${owner.start}: ${owner.command}` : "a run starting"}; waiting, ${Math.max(place, 0) + 1} of ${Math.max(q.length, 1)} in the queue (one bench at a time on this machine)`);
    }
    await sleep(1000);
  }
}

/**
 * Takes the machine-wide bench lock for this whole process (waits its turn
 * in the queue; breaks the lock only when its owner is dead). A tool started
 * by a bench that holds it (BENCH_LOCK_PID) runs under its lock.
 */
export async function acquireBenchLock(command = process.argv.slice(1).join(" ")) {
  install();
  const parent = Number(process.env.BENCH_LOCK_PID);
  if (parent && parent !== process.pid && alive(parent)) return;
  lockCommand = command;
  await waitTurn();
}

/**
 * Between two scenarios of a long run: once this run has held the lock for
 * --hold-minutes (default 10) and another bench is waiting, hands the lock
 * on and queues again at the back, so runs interleave instead of one waiting
 * out a 30-minute run. Its Chrome and server stay up meanwhile; `idle` first
 * closes every tab of its Chrome on a page (bench-map.mjs: idleChrome).
 */
export async function shareBenchLock(args = process.argv, idle = async () => {}) {
  if (!held) return;
  const i = args.indexOf("--hold-minutes");
  const minutes = i >= 0 ? Number(args[i + 1]) : 10;
  if (Date.now() - heldSince < minutes * 60000 || queue().length === 0) return;
  console.log(`bench lock: held ${minutes} min and others are waiting; handing it on, then queueing again`);
  // Nothing of this run may draw while another holds the lock (a tab left
  // on the map drew at 60 frames a second, ~130 % CPU, skewing both runs).
  await idle();
  release();
  await waitTurn();
}

/**
 * Kills headless Chromes left by crashed runs (a bench-map-chrome-* profile,
 * their parent gone: launchd's) and deletes the temporary profiles no
 * running Chrome uses.
 */
export function clearOrphans() {
  if (WINDOWS) return clearRecorded();
  let ps = "";
  try {
    ps = execSync("ps -axo pid=,ppid=,command=", { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  } catch {
    return;
  }
  const inUse = new Set();
  for (const line of ps.split("\n")) {
    const m = line.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/);
    if (!m) continue;
    const dir = m[3].match(/--user-data-dir=(\S*bench-map-chrome-[^\s/]+)/)?.[1];
    if (!dir) continue;
    if (Number(m[2]) === 1) {
      console.log(`killing an orphaned bench Chrome (pid ${m[1]}, ${dir})`);
      killTree(Number(m[1]), "SIGKILL");
    } else inUse.add(dir);
  }
  for (const name of readdirSync(tmpdir()))
    if (name.startsWith("bench-map-chrome-") && !inUse.has(join(tmpdir(), name)))
      try {
        rmSync(join(tmpdir(), name), { recursive: true, force: true });
      } catch {}
}

/**
 * The same on Windows, from what dead runs wrote down (track). A process is
 * killed only when it has the number written AND started when it was written:
 * a number alone may be someone else's by now. When Windows doesn't say when
 * they started, nothing is touched and the next run tries again.
 */
function clearRecorded() {
  let names = [];
  try {
    names = readdirSync(RECORDS).filter((n) => /^\d+-\d+\.json$/.test(n));
  } catch {}
  for (const n of names) {
    const [since, owner] = n.replace(".json", "").split("-").map(Number);
    if (stillRuns(owner, since)) continue;
    const file = join(RECORDS, n);
    let left;
    try {
      left = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      rmSync(file, { force: true }); // cut short as its run died: nothing to go by
      continue;
    }
    const running = startTimes(left.children.map((c) => c.pid));
    if (!running) continue;
    for (const { pid, at } of left.children) {
      const began = running.get(pid);
      if (began === undefined || began > at + 1000 || began < at - 15000) continue;
      console.log(`killing what a crashed bench (pid ${owner}) left running: pid ${pid}`);
      killTree(pid);
    }
    let stuck = false;
    for (const dir of left.profiles) {
      if (dirname(dir) !== tmpdir() || !basename(dir).startsWith("bench-map-chrome-")) continue;
      try {
        rmSync(dir, { recursive: true, force: true, maxRetries: 7, retryDelay: 100 });
      } catch {
        stuck = true;
      }
    }
    if (!stuck) rmSync(file, { force: true });
  }
}

/** Refuses to start above a load ceiling (--max-load; machine.mjs LIMITS) unless --force. */
export async function checkLoad(args) {
  const i = args.indexOf("--max-load");
  const max = i >= 0 ? Number(args[i + 1]) : LIMITS.max;
  const { value: load, text } = await machineLoad();
  if (load > max && !args.includes("--force")) {
    console.error(`load ${text}${WINDOWS ? ` (${LOAD_MEASURE})` : ""} is over ${max}: not starting (the numbers would be noise, and the machine is shared). Wait, or pass --force (results are marked noisy) or --max-load N.`);
    process.exit(2);
  }
  return load;
}

/** Everything a bench entry point does first: lock, orphans, load. */
export async function guard(args) {
  await acquireBenchLock();
  if (Number(process.env.BENCH_LOCK_PID) === process.pid) {
    clearOrphans();
    await checkLoad(args);
  }
}
