// Prints a probe JSON compactly (passes, objects, profile, allocations, GPU memory).
import { readFileSync } from "node:fs";
import { name } from "./resolve.mjs";
import { showHotLines } from "./cpuprofile.mjs";
const o = JSON.parse(readFileSync(process.argv[2], "utf8"));
if (o.error) console.log("ERROR", o.error.slice(0, 300));
console.log(`fps ${o.fps} mean ${o.meanMs} p95 ${o.p95} | render() CPU ${o.renderCpuMs} ms x${o.rendersPerFrame} | draws/frame ${o.drawsPerFrame} objCpu ${o.objCpuSum} ms | react ${o.reactCommitsPerSec}/s | heap +${o.heapDeltaMBperSec} MB/s`);
const p = o.profiler;
if (p) console.log(`profiler: gpu ${p.gpuMs?.toFixed(2)} compute ${p.computeMs?.toFixed(2)} draws ${p.draws} tris ${(p.tris / 1e6).toFixed(2)}M parts ${Object.entries(p.parts).filter(([, v]) => v > 0.05).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(", ")}`);
console.log("passes:", o.gpuPassesMsPerFrame.slice(0, 10).map((x) => `${x[0]} ${x[1]}ms x${x[2]}`).join(" | "));
console.log("objects:", o.objCpu.slice(0, 10).map((x) => `${x[0]} ${x[1]}ms x${x[2]}`).join(" | "));
console.log("cpu ms/s:", o.cpuProfile.top.filter(([k]) => !/^\((program|idle)\)/.test(k)).slice(0, 18).map(([k, v]) => `${v} ${name(k).replace(/src\/app\/estudio\/mapa\//, "").replace(/node_modules\/three\/build\//, "")}`).join(" | "));
if (o.cpuProfile.lines) console.log(showHotLines(o.cpuProfile.lines, ""));
console.log(`alloc ${o.alloc.MBperSec} MB/s:`, o.alloc.top.slice(0, 8).map(([k, v]) => `${v} ${name(k).replace(/src\/app\/estudio\/mapa\//, "")}`).join(" | "));
const g = o.gpu;
console.log(`GPU textures ${g.texCount} = ${g.texMB} MB, buffers ${g.bufMB} MB, info total ${(g.info.total / 1e6).toFixed(0)} MB (textures ${(g.info.texturesSize / 1e6).toFixed(0)}, attributes ${(g.info.attributesSize / 1e6).toFixed(0)}, index ${(g.info.indexAttributesSize / 1e6).toFixed(0)}, storage ${(g.info.storageAttributesSize / 1e6).toFixed(0)}), heap ${g.heapMB} MB, pipelines ${g.pipelines}, shader modules ${g.shaders}`);
console.log("top textures:", g.texGroups.slice(0, 14).map((t) => `${t[1]}x ${t[0].replace("RT ", "")} ${t[2]}MB`).join(" | "));
