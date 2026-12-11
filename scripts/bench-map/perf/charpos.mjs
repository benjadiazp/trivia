// chunk.js:charPos → source via the source map.
import { readFileSync } from "node:fs";
import { name } from "./resolve.mjs";
const dir = new URL("../../../.next/static/chunks", import.meta.url).pathname;
for (const arg of process.argv.slice(2)) {
  const [chunk, pos] = arg.split(":");
  const text = readFileSync(`${dir}/${chunk}`, "utf8");
  const before = text.slice(0, Number(pos));
  const line = before.split("\n").length;
  const col = Number(pos) - (before.lastIndexOf("\n") + 1);
  console.log(arg, "→", name(`fn ${chunk}:${line - 1}:${col}`));
}
