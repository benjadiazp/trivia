// Names the creation stacks of the largest GPU texture groups in a probe JSON.
import { readFileSync } from "node:fs";
import { name } from "./resolve.mjs";
const g = JSON.parse(readFileSync(process.argv[2], "utf8")).gpu;
for (const t of g.texGroups.slice(0, Number(process.argv[3] ?? 16))) {
  const frames = t[3].split(" < ").map((f) => {
    const m = f.match(/^(\S+) \(([\w.-]+\.js):(\d+):(\d+)\)$/) ?? f.match(/^()([\w.-]+\.js):(\d+):(\d+)$/);
    return m ? name(`${m[1] || "(anon)"} ${m[2]}:${m[3] - 1}:${m[4] - 1}`) : f;
  });
  console.log(`${t[2]} MB  ${t[1]} x ${t[0]}\n    ${frames.filter((x) => !/three\.(webgpu|core|tsl)\.js/.test(x)).slice(0, 3).join(" < ")}`);
}
