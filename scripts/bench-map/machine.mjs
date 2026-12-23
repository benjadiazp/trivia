// What the benches ask of the machine that Windows answers differently from
// a Mac: how busy it is, when a process started, which servers run, and
// where temporary files go. On the Mac every answer is what it always was
// (the load average, lsof, /tmp).
import { execFile, execFileSync, execSync } from "node:child_process";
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
