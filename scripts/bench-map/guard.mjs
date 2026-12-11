// Keeps the map's benchmarks from swamping the machine (several agents bench
// on it): one bench at a time machine-wide (a lock), no Chrome or server
// left running after a run however it ends, orphans of crashed runs cleared,
// and a ceiling on the load a run may start under.
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { loadavg, tmpdir } from "node:os";
import { join } from "node:path";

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

// --- Children: every process a run starts, killed with it -------------------
const children = new Set();
/** Tracks a child process (Chrome, next start): killed, with its own children, when this process ends. */
export function track(proc) {
  children.add(proc);
  proc.once("exit", () => children.delete(proc));
  return proc;
}
/** Kills a process and everything it started (Chrome's helpers). */
export function killTree(pid, signal = "SIGTERM") {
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
};

// --- The lock ---------------------------------------------------------------
let held = false;
const release = () => {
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

/**
 * Takes the machine-wide bench lock for this whole process (waits while
 * another live run holds it; breaks it only when its owner is dead). A tool
 * started by a bench that holds it (BENCH_LOCK_PID) runs under its lock.
 */
export async function acquireBenchLock(command = process.argv.slice(1).join(" ")) {
  install();
  const parent = Number(process.env.BENCH_LOCK_PID);
  if (parent && alive(parent)) return;
  let said = 0;
  for (;;) {
    try {
      mkdirSync(LOCK);
      writeFileSync(join(LOCK, "owner.json"), JSON.stringify({ pid: process.pid, start: new Date().toISOString(), command }));
      held = true;
      process.env.BENCH_LOCK_PID = String(process.pid);
      return;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
    let owner = null;
    try {
      owner = JSON.parse(readFileSync(join(LOCK, "owner.json"), "utf8"));
    } catch {}
    // A lock without its owner file yet is being taken: wait. One whose owner is gone is broken.
    if (owner && !alive(owner.pid)) {
      console.log(`bench lock: its owner ${owner.pid} (${owner.command}) is gone; taking it`);
      rmSync(LOCK, { recursive: true, force: true });
      continue;
    }
    if (Date.now() - said > 30000) {
      said = Date.now();
      console.log(`bench lock held by ${owner ? `pid ${owner.pid} since ${owner.start}: ${owner.command}` : "a run starting"}; waiting (one bench at a time on this machine)`);
    }
    await sleep(2000);
  }
}

/**
 * Kills headless Chromes left by crashed runs (a bench-map-chrome-* profile,
 * their parent gone: launchd's) and deletes the temporary profiles no
 * running Chrome uses.
 */
export function clearOrphans() {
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

/** Refuses to start above a load ceiling (--max-load, default 12) unless --force. */
export function checkLoad(args) {
  const i = args.indexOf("--max-load");
  const max = i >= 0 ? Number(args[i + 1]) : 12;
  const load = loadavg()[0];
  if (load > max && !args.includes("--force")) {
    console.error(`load ${load.toFixed(1)} is over ${max}: not starting (the numbers would be noise, and the machine is shared). Wait, or pass --force (results are marked noisy) or --max-load N.`);
    process.exit(2);
  }
  return load;
}

/** Everything a bench entry point does first: lock, orphans, load. */
export async function guard(args) {
  await acquireBenchLock();
  if (Number(process.env.BENCH_LOCK_PID) === process.pid) {
    clearOrphans();
    checkLoad(args);
  }
}
