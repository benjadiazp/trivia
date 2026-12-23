// What the benches ask of the machine that Windows answers differently from
// a Mac: how busy it is, when a process started, which servers run, and
// where temporary files go. On the Mac every answer is what it always was
// (the load average, lsof, /tmp).
import { execFile, execFileSync, execSync, spawn } from "node:child_process";
import { cpus, loadavg, tmpdir } from "node:os";

export const WINDOWS = process.platform === "win32";
/** Where the tools write when no --out is given. */
export const TMP = WINDOWS ? tmpdir().replaceAll("\\", "/") : "/tmp";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- How busy the machine is -------------------------------------------------
// Windows has no load average (os.loadavg() is always 0 there). Its stand-in
// is a percentage: the busier of the CPU (all cores, over 1.5 s) and the
// graphics card. nvidia-smi gives the card's use at its present clock, and an
// idle card runs at a third of its speed: 50 % there is little work. So its
// use is scaled by the clock, to a share of what the whole card can do.
export const LOAD_MEASURE = WINDOWS ? "% busy, the higher of CPU and GPU (GPU use scaled by its clock)" : "1-minute load average";
/** The limits of --max-load and --quiet, in the machine's own measure; `rise` is what the end of a scenario may add. */
export const LIMITS = WINDOWS ? { max: 85, quiet: 25, rise: 10 } : { max: 12, quiet: 4.5, rise: 2 };

const cpuTimes = () => {
  let busy = 0;
  let all = 0;
  for (const { times } of cpus()) {
    const t = times.user + times.nice + times.sys + times.idle + times.irq;
    all += t;
    busy += t - times.idle;
  }
  return { busy, all };
};
/** The card's use (%, of its full speed) and its clock now; null without nvidia-smi. */
export const gpuNow = () =>
  new Promise((resolve) =>
    execFile("nvidia-smi", ["--query-gpu=utilization.gpu,clocks.gr,clocks.max.gr", "--format=csv,noheader,nounits"], { windowsHide: true, timeout: 5000 }, (e, out) => {
      const [use, clock, max] = e ? [] : out.split("\n")[0].split(",").map(Number);
      resolve(use >= 0 && clock > 0 && max > 0 ? { use: (use * clock) / max, clock } : null);
    })
  );

/**
 * How busy the machine is now: `value` is the figure held against the limits,
 * `list` what a report keeps, `text` for people. Takes 1.5 s on Windows, so
 * it is asked while the bench's own tab is closed: it then counts the others'
 * work, not the bench's.
 */
export async function machineLoad() {
  if (!WINDOWS) {
    const list = loadavg().map((x) => Number(x.toFixed(2)));
    return { value: loadavg()[0], list, text: loadavg()[0].toFixed(1) };
  }
  const from = cpuTimes();
  const gpus = [];
  for (let i = 0; i < 3; i++) {
    await sleep(500);
    gpus.push(await gpuNow());
  }
  const to = cpuTimes();
  const cpu = Math.round((100 * (to.busy - from.busy)) / Math.max(1, to.all - from.all));
  const read = gpus.filter(Boolean);
  const gpu = read.length ? Math.round(read.reduce((a, g) => a + g.use, 0) / read.length) : null;
  return { value: Math.max(cpu, gpu ?? 0), list: [cpu, ...(gpu === null ? [] : [gpu])], text: `CPU ${cpu} %, GPU ${gpu === null ? "not read" : `${gpu} %`}` };
}

// --- What others use while a scenario is measured (Windows) --------------------
// machineLoad looks before and after, with the bench's tab closed: a game that
// comes and goes was read at 1 % and 5 % and the run called quiet
// (2026-12-23). In between, the card's use as a whole says nothing, since the
// bench's own map is most of it, and nvidia-smi doesn't tell processes apart on
// a desktop card. Windows does: its "GPU Engine" counters give each process's
// share of the card's time. typeperf reads them once a second in one process
// (measured: half a second of one core in 10 s; a PowerShell reading takes
// 2.7 s each), and nvidia-smi the clock in another.

/**
 * Starts watching; `stop(from, to, own, ownCpuMs)` ends it and sums up what
 * was used between two moments (Date.now()) by processes other than `own`
 * (the bench's Chrome). typeperf lists the processes when it starts: start it
 * a few seconds before the measuring (WATCH_LEAD), no more, or a program
 * opened meanwhile isn't seen. `track`: guard.mjs's, so both die with the run.
 * Null on the Mac.
 */
export const WATCH_LEAD = 4000;
export function watchOthers(track) {
  if (!WINDOWS) return null;
  const lines = (cmd, args, read) => {
    const p = track(spawn(cmd, args, { windowsHide: true, stdio: ["ignore", "pipe", "ignore"] }));
    p.on("error", () => {}); // not installed: what it gives stays unread
    let rest = "";
    p.stdout.on("data", (d) => {
      const all = (rest + d).split("\n");
      rest = all.pop();
      for (const l of all) read(l.trim(), Date.now());
    });
    return p;
  };
  const uses = []; // { at, by: Map(pid → % of the card's time in the second before) }
  const card = []; // { at, use, clock }
  let pids = null;
  const engines = ["3D", "Compute*"].map((e) => `\\GPU Engine(*engtype_${e})\\Utilization Percentage`);
  const procs = [
    lines("typeperf", [...engines, "-si", "1"], (l, at) => {
      const cells = l.split('","').map((x) => x.replaceAll('"', ""));
      if (cells.length < 2) return;
      if (!pids) return void (pids = cells.map((c) => Number(/pid_(\d+)/.exec(c)?.[1] ?? NaN)));
      const by = new Map();
      cells.forEach((c, i) => Number(c) > 0 && pids[i] >= 0 && by.set(pids[i], (by.get(pids[i]) ?? 0) + Number(c)));
      uses.push({ at, by });
    }),
    lines("nvidia-smi", ["--query-gpu=utilization.gpu,clocks.gr", "--format=csv,noheader,nounits", "-lms", "1000"], (l, at) => {
      const [use, clock] = l.split(",").map(Number);
      if (use >= 0 && clock > 0) card.push({ at, use, clock });
    }),
  ];
  const mean = (list) => (list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : null);
  const peak = (list) => (list.length ? Math.round(Math.max(...list)) : null);
  let cpuFrom = null;
  return {
    /** The measuring starts: the CPU is counted from here. */
    begin: () => void (cpuFrom = cpuTimes()),
    stop(from, to, own, ownCpuMs) {
      const cpuTo = cpuTimes();
      for (const p of procs) if (p.pid && p.exitCode === null) p.kill();
      // A reading is of the second before it.
      const within = (x) => x.at >= from + 700 && x.at <= to + 300;
      const rows = uses.filter(within);
      const seen = card.filter(within);
      const others = rows.map((r) => [...r.by].reduce((a, [pid, v]) => a + (own.has(pid) ? 0 : v), 0));
      const ours = rows.map((r) => [...r.by].reduce((a, [pid, v]) => a + (own.has(pid) ? v : 0), 0));
      const each = new Map();
      for (const r of rows) for (const [pid, v] of r.by) if (!own.has(pid)) each.set(pid, (each.get(pid) ?? 0) + v / rows.length);
      const [pid, share] = [...each].sort((a, b) => b[1] - a[1])[0] ?? [];
      const all = cpuFrom ? cpuTo.all - cpuFrom.all : 0;
      return {
        samples: rows.length,
        // % of the card's time (not scaled by its clock, unlike machineLoad: time taken is time the map waits).
        gpu: rows.length ? { mean: mean(others), peak: peak(others), bench: mean(ours) } : null,
        busiest: share >= 1 ? { name: processName(pid), pid, gpu: Math.round(share) } : null,
        // The whole card, the bench's own work included.
        card: { mean: mean(seen.map((s) => s.use)), peak: peak(seen.map((s) => s.use)) },
        clockMHz: seen.length ? seen.map((s) => s.clock).sort((a, b) => a - b)[seen.length >> 1] : null,
        // % of all cores, without the bench's Chrome.
        cpu: all > 0 && ownCpuMs != null ? Math.max(0, Math.round((100 * (cpuTo.busy - cpuFrom.busy - ownCpuMs)) / all)) : null,
      };
    },
  };
}
const processName = (pid) => {
  try {
    return /^"([^"]+)"/.exec(execFileSync("tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], { encoding: "utf8", windowsHide: true, timeout: 10000 }).trim())?.[1] ?? "(gone)";
  } catch {
    return "(unknown)";
  }
};

// --- Processes (Windows) -----------------------------------------------------
/**
 * When each of these processes started (ms), as a Map without the ones that
 * are gone; null when Windows didn't answer. Windows gives a dead process's
 * number to a new one soon, so a number alone doesn't say it is the same.
 */
export function startTimes(pids) {
  if (!pids.length) return new Map();
  try {
    const filter = pids.map((p) => `ProcessId=${Number(p)}`).join(" or ");
    const out = execFileSync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", `$ErrorActionPreference='Stop'; Get-CimInstance Win32_Process -Filter '${filter}' | ForEach-Object { "$($_.ProcessId) $([DateTimeOffset]::new($_.CreationDate).ToUnixTimeMilliseconds())" }`],
      { encoding: "utf8", windowsHide: true, timeout: 30000, stdio: ["ignore", "pipe", "ignore"] }
    );
    return new Map(out.split("\n").map((l) => l.trim().split(" ").map(Number)).filter((x) => x.length === 2));
  } catch {
    return null;
  }
}

/** Servers listening on 30xx ports, but for this run's own: they share the machine. */
export function otherServers(port) {
  const sh = (cmd) => {
    try {
      return execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    } catch {
      return "";
    }
  };
  if (!WINDOWS)
    return sh("lsof -nP -iTCP -sTCP:LISTEN")
      .split("\n")
      .filter((l) => /:30\d\d\b/.test(l))
      .map((l) => l.replace(/\s+/g, " ").split(" ").slice(-2).join(" "))
      .filter((l) => !l.includes(`:${port} `));
  // "TCP  127.0.0.1:3031  0.0.0.0:0  LISTENING  57920": the state is in
  // Windows' own language, so a listener is told by its empty far end.
  const found = new Set();
  for (const l of sh("netstat -ano -p TCP").split("\n").concat(sh("netstat -ano -p TCPv6").split("\n"))) {
    const [, here, there, , pid] = l.trim().split(/\s+/);
    const own = here?.match(/:(30\d\d)$/)?.[1];
    if (own && /:0$/.test(there) && Number(own) !== port) found.add(`:${own} (pid ${pid})`);
  }
  return [...found];
}
