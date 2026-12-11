// chunk.js:charPos → source via the source map.
// node charpos.mjs <chunk.js:pos>...  (BENCH_BUILD=<project dir> for another build)
import { nameAt } from "./resolve.mjs";
for (const arg of process.argv.slice(2)) console.log(arg, "→", nameAt(arg));
