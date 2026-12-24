// Reads V8 heap snapshots too big for JSON.parse (the map's are 1-3 GB),
// and compares two of the same session: what grew, by constructor, and the
// shortest path from the roots that keeps a sample of the new objects alive.
//
//   node --max-old-space-size=8192 scripts/bench-map/snapshot.mjs A.heapsnapshot B.heapsnapshot
//   node --max-old-space-size=8192 scripts/bench-map/snapshot.mjs A.heapsnapshot   (one: ArrayBuffers by holder)
//
// Node ids are stable within a session, so "new" means in B and not in A.
import { closeSync, openSync, readSync } from "node:fs";
import { pathToFileURL } from "node:url";

const CHUNK = 1 << 26;

// Byte-level reader over the file.
function reader(path) {
  const fd = openSync(path, "r");
  const buf = Buffer.allocUnsafe(CHUNK);
  let len = 0;
  let pos = 0;
  const fill = () => {
    len = readSync(fd, buf, 0, CHUNK, null);
    pos = 0;
    return len > 0;
  };
  return {
    /** The next byte, or -1 at the end. */
    next() {
      if (pos >= len && !fill()) return -1;
      return buf[pos++];
    },
    /** Skips to just after `text` (ASCII), returning what came before it (when asked). */
    skipTo(text, keep = false) {
      const t = Buffer.from(text);
      let m = 0;
      const kept = [];
      for (;;) {
        const c = this.next();
        if (c < 0) throw new Error(`${text} not found`);
        if (keep) kept.push(c);
        if (c === t[m]) {
          m++;
          if (m === t.length) return keep ? Buffer.from(kept.slice(0, -t.length)).toString() : null;
        } else m = c === t[0] ? 1 : 0;
      }
    },
    close() {
      closeSync(fd);
    },
  };
}

// Reads a JSON array of non-negative integers into a typed array of `count` items.
function readInts(r, count) {
  const out = new Float64Array(count);
  let i = 0;
  let v = 0;
  let inNum = false;
  for (;;) {
    const c = r.next();
    if (c >= 48 && c <= 57) {
      v = v * 10 + (c - 48);
      inNum = true;
    } else {
      if (inNum) {
        out[i++] = v;
        v = 0;
        inNum = false;
      }
      if (c === 93 || c < 0) break; // ]
    }
  }
  if (i !== count) throw new Error(`read ${i} numbers, expected ${count}`);
  return out;
}

// Reads the "strings" array (JSON strings).
function readStrings(r) {
  const out = [];
  let bytes = [];
  let esc = false;
  let inStr = false;
  for (;;) {
    const c = r.next();
    if (c < 0) break;
    if (!inStr) {
      if (c === 34) {
        inStr = true;
        bytes = [];
        esc = false;
      } else if (c === 93) break;
      continue;
    }
    if (esc) {
      bytes.push(c);
      esc = false;
    } else if (c === 92) {
      bytes.push(c);
      esc = true;
    } else if (c === 34) {
      const s = Buffer.from(bytes).toString();
      let v = s;
      if (s.includes("\\"))
        try {
          v = JSON.parse(`"${s}"`);
        } catch {
          // Cut in the middle of an escape (long strings are cut at 400 bytes).
        }
      out.push(v);
      inStr = false;
    } else if (bytes.length < 400) bytes.push(c);
    else if (bytes.length === 400) bytes.push(46, 46, 46);
  }
  return out;
}

export function readSnapshot(path) {
  const r = reader(path);
  const head = r.skipTo('"nodes":[', true);
  const meta = JSON.parse(head.replace(/^\{"snapshot":/, "").replace(/,\s*$/, "")).meta;
  const nodeCount = Number(head.match(/"node_count":(\d+)/)[1]);
  const edgeCount = Number(head.match(/"edge_count":(\d+)/)[1]);
  const NF = meta.node_fields.length;
  const EF = meta.edge_fields.length;
  const nodes = readInts(r, nodeCount * NF);
  r.skipTo('"edges":[');
  const edges = readInts(r, edgeCount * EF);
  r.skipTo('"strings":[');
  const strings = readStrings(r);
  r.close();
  return { meta, nodes, edges, strings, nodeCount, edgeCount, NF, EF };
}

export function describe(s) {
  const nf = s.meta.node_fields;
  const ef = s.meta.edge_fields;
  const T = nf.indexOf("type");
  const N = nf.indexOf("name");
  const ID = nf.indexOf("id");
  const SZ = nf.indexOf("self_size");
  const EC = nf.indexOf("edge_count");
  const ET = ef.indexOf("type");
  const EN = ef.indexOf("name_or_index");
  const ETO = ef.indexOf("to_node");
  const nodeTypes = s.meta.node_types[T];
  const edgeTypes = s.meta.edge_types[ET];
  const typeOf = (n) => nodeTypes[s.nodes[n * s.NF + T]];
  const nameOf = (n) => s.strings[s.nodes[n * s.NF + N]];
  const idOf = (n) => s.nodes[n * s.NF + ID];
  const sizeOf = (n) => s.nodes[n * s.NF + SZ];
  // A class for grouping: constructor name for objects, the type otherwise.
  const classOf = (n) => {
    const t = typeOf(n);
    if (t === "object" || t === "native") return nameOf(n);
    if (t === "closure") return `closure ${nameOf(n)}`;
    if (t === "hidden" || t === "array" || t === "code" || t === "object shape") return `(${t}) ${nameOf(n).slice(0, 40)}`;
    return `(${t})`;
  };
  // First edge of each node.
  const firstEdge = new Float64Array(s.nodeCount + 1);
  for (let n = 0, e = 0; n < s.nodeCount; n++) {
    firstEdge[n] = e;
    e += s.nodes[n * s.NF + EC] * s.EF;
  }
  firstEdge[s.nodeCount] = s.edges.length;
  return { typeOf, nameOf, idOf, sizeOf, classOf, firstEdge, ET, EN, ETO, edgeTypes };
}

/** Per class: count and self size. */
export function census(s, d) {
  const m = new Map();
  for (let n = 0; n < s.nodeCount; n++) {
    const k = d.classOf(n);
    let e = m.get(k);
    if (!e) m.set(k, (e = { count: 0, size: 0 }));
    e.count++;
    e.size += d.sizeOf(n);
  }
  return m;
}

/** Shortest path from the root to each of `targets` (node indices), weak edges left out. */
export function pathsTo(s, d, targets) {
  const parent = new Int32Array(s.nodeCount).fill(-1);
  const parentEdge = new Float64Array(s.nodeCount).fill(-1);
  const queue = new Int32Array(s.nodeCount);
  let head = 0;
  let tail = 0;
  queue[tail++] = 0;
  parent[0] = 0;
  const want = new Set(targets);
  let found = 0;
  while (head < tail && found < want.size) {
    const n = queue[head++];
    for (let e = d.firstEdge[n]; e < d.firstEdge[n + 1]; e += s.EF) {
      const type = d.edgeTypes[s.edges[e + d.ET]];
      if (type === "weak" || type === "shortcut") continue;
      const to = s.edges[e + d.ETO] / s.NF;
      if (parent[to] !== -1) continue;
      parent[to] = n;
      parentEdge[to] = e;
      queue[tail++] = to;
      if (want.has(to)) found++;
    }
  }
  const edgeName = (e) => {
    const type = d.edgeTypes[s.edges[e + d.ET]];
    const v = s.edges[e + d.EN];
    return type === "element" || type === "hidden" ? `[${v}]` : `.${s.strings[v]}`;
  };
  // With DETAIL=1, each step also lists the holder's own property names (to tell minified classes apart).
  const props = (n) => {
    const names = [];
    for (let e = d.firstEdge[n]; e < d.firstEdge[n + 1] && names.length < 14; e += s.EF) if (d.edgeTypes[s.edges[e + d.ET]] === "property") names.push(s.strings[s.edges[e + d.EN]]);
    return names.length ? ` {${names.join(", ")}}` : "";
  };
  // A property's target node, by name.
  const prop = (n, name) => {
    for (let e = d.firstEdge[n]; e < d.firstEdge[n + 1]; e += s.EF) if (d.edgeTypes[s.edges[e + d.ET]] === "property" && s.strings[s.edges[e + d.EN]] === name) return s.edges[e + d.ETO] / s.NF;
    return -1;
  };
  const str = (n, name) => {
    const t = prop(n, name);
    return t >= 0 && d.typeOf(t).includes("string") ? d.nameOf(t) : "";
  };
  // A three.js render object: what it draws (the object's type and name, the material's).
  const owner = (n) => {
    const o = prop(n, "object");
    const m = prop(n, "material");
    if (o < 0 || m < 0) return "";
    const g = prop(o, "geometry");
    const parent = prop(o, "parent");
    const keys = (n) => {
      const names = [];
      for (let e = d.firstEdge[n]; e < d.firstEdge[n + 1]; e += s.EF) if (d.edgeTypes[s.edges[e + d.ET]] === "property") names.push(s.strings[s.edges[e + d.EN]]);
      return names.filter((x) => x !== "__proto__");
    };
    const attrs = g >= 0 && prop(g, "attributes") >= 0 ? keys(prop(g, "attributes")).join(",") : "";
    const listeners = g >= 0 && prop(g, "_listeners") >= 0 ? keys(prop(g, "_listeners")).join(",") : "";
    const ud = prop(o, "userData") >= 0 ? keys(prop(o, "userData")).join(",") : "";
    // A node material's own nodes (colorNode, positionNode...) tell them apart.
    const nodes = keys(m).filter((k) => /Node$/.test(k) && prop(m, k) >= 0 && d.typeOf(prop(m, k)) === "object").join(",");
    return ` [object ${str(o, "type")} "${str(o, "name")}" parent ${parent >= 0 ? d.classOf(parent) + ' "' + str(parent, "name") + '"' : "none"} userData {${ud}}, material ${str(m, "type")} "${str(m, "name")}" {${nodes}}, geometry ${g >= 0 ? str(g, "type") : "?"} (${attrs}) listeners {${listeners}}]`;
  };
  // Meshes no longer in the scene that still have render objects: one per kind (owner()).
  pathsTo.orphans = (isNew) => {
    const seen = new Map();
    for (let n = 0; n < s.nodeCount; n++) {
      if (d.typeOf(n) !== "object" || prop(n, "lightsNode") < 0 || prop(n, "geometry") < 0 || !isNew(n)) continue;
      const o = prop(n, "object");
      if (o < 0 || prop(o, "parent") >= 0 && d.typeOf(prop(o, "parent")) === "object") continue;
      const k = owner(n);
      if (!seen.has(k)) seen.set(k, o);
    }
    return [...seen];
  };
  // three.js render objects (WebGPU) in the snapshot, grouped by what they draw.
  pathsTo.owners = (isNew) => {
    const groups = new Map();
    for (let n = 0; n < s.nodeCount; n++) {
      if (d.typeOf(n) !== "object" || prop(n, "lightsNode") < 0 || prop(n, "geometry") < 0) continue;
      const k = `${isNew(n) ? "new" : "old"} ${owner(n)}`;
      groups.set(k, (groups.get(k) ?? 0) + 1);
    }
    return [...groups].sort((a, b) => b[1] - a[1]);
  };
  return targets.map((t) => {
    if (parent[t] === -1) return "(unreachable)";
    const parts = [];
    for (let n = t; n !== 0 && parts.length < 40; n = parent[n]) parts.push(`${edgeName(parentEdge[n])} → ${d.classOf(n)}${process.env.DETAIL ? props(n) : ""}${owner(n)}`);
    return parts.reverse().join("\n      ");
  });
}

/**
 * One snapshot: the ArrayBuffers' bytes (typed arrays: geometries, pictures,
 * heights) by what holds them, the last steps of the shortest path from the
 * roots (indices collapsed), biggest first.
 */
export function buffersByOwner(s, d, steps = 7) {
  const parent = new Int32Array(s.nodeCount).fill(-1);
  const parentEdge = new Float64Array(s.nodeCount).fill(-1);
  const queue = new Int32Array(s.nodeCount);
  let head = 0;
  let tail = 0;
  queue[tail++] = 0;
  parent[0] = 0;
  while (head < tail) {
    const n = queue[head++];
    for (let e = d.firstEdge[n]; e < d.firstEdge[n + 1]; e += s.EF) {
      const type = d.edgeTypes[s.edges[e + d.ET]];
      if (type === "weak" || type === "shortcut") continue;
      const to = s.edges[e + d.ETO] / s.NF;
      if (parent[to] !== -1) continue;
      parent[to] = n;
      parentEdge[to] = e;
      queue[tail++] = to;
    }
  }
  const name = (e) => {
    const type = d.edgeTypes[s.edges[e + d.ET]];
    return type === "element" || type === "hidden" ? "[]" : "." + String(s.strings[s.edges[e + d.EN]]).replace(/^\d+ \/ part of key.*/, "{weak}");
  };
  const groups = new Map();
  let total = 0;
  for (let n = 0; n < s.nodeCount; n++) {
    if (d.classOf(n) !== "system / JSArrayBufferData" || parent[n] === -1) continue;
    const size = d.sizeOf(n);
    total += size;
    const parts = [];
    for (let m = n; m !== 0 && parts.length < steps + 3; m = parent[m]) parts.push(name(parentEdge[m]));
    const sig = parts.reverse().filter((x) => x !== ".backing_store" && x !== ".buffer").slice(-steps).join("");
    groups.set(sig, (groups.get(sig) ?? 0) + size);
  }
  return { total, rows: [...groups].sort((x, y) => y[1] - x[1]) };
}

/**
 * One snapshot: every byte (self sizes) by the first `depth` steps of its
 * shortest path from the roots, a rough "who holds what" (each object counted
 * once, under the holder the search reached it through first).
 */
export function heapByPrefix(s, d, depth = 10) {
  const sig = new Int32Array(s.nodeCount).fill(-1);
  const level = new Uint8Array(s.nodeCount);
  const names = [""];
  const ids = new Map([["", 0]]);
  const intern = (k) => {
    let i = ids.get(k);
    if (i === undefined) ids.set(k, (i = names.push(k) - 1));
    return i;
  };
  const queue = new Int32Array(s.nodeCount);
  let head = 0;
  let tail = 0;
  queue[tail++] = 0;
  sig[0] = 0;
  while (head < tail) {
    const n = queue[head++];
    for (let e = d.firstEdge[n]; e < d.firstEdge[n + 1]; e += s.EF) {
      const type = d.edgeTypes[s.edges[e + d.ET]];
      if (type === "weak" || type === "shortcut") continue;
      const to = s.edges[e + d.ETO] / s.NF;
      if (sig[to] !== -1) continue;
      level[to] = Math.min(255, level[n] + 1);
      if (level[n] < depth) {
        const name = type === "element" || type === "hidden" ? "[]" : "." + String(s.strings[s.edges[e + d.EN]]).replace(/^\d+ \/ part of key.*/, "{weak}").slice(0, 30);
        sig[to] = intern(names[sig[n]] + name);
      } else sig[to] = sig[n];
      queue[tail++] = to;
    }
  }
  const sums = new Float64Array(names.length);
  for (let n = 0; n < s.nodeCount; n++) if (sig[n] >= 0) sums[sig[n]] += d.sizeOf(n);
  // Roll each prefix's bytes up into its own line only (not its parents): lines are disjoint.
  return [...sums].map((v, i) => [names[i], v]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
}

async function main() {
  const [a, b] = process.argv.slice(2);
  if (!b) {
    const A = readSnapshot(a);
    const dA = describe(A);
    if (process.env.PREFIX) {
      for (const [k, v] of heapByPrefix(A, dA, Number(process.env.PREFIX)).slice(0, Number(process.env.TOP ?? 40))) console.log(`  ${(v / 1e6).toFixed(1).padStart(7)} MB  ${k}`);
      return;
    }
    const { total, rows } = buffersByOwner(A, dA, Number(process.env.STEPS ?? 7));
    console.log(`ArrayBuffers: ${(total / 1e6).toFixed(1)} MB, by what holds them:`);
    for (const [k, v] of rows.slice(0, Number(process.env.TOP ?? 40))) console.log(`  ${(v / 1e6).toFixed(1).padStart(7)} MB  ${k}`);
    return;
  }
  const t0 = Date.now();
  const A = readSnapshot(a);
  const dA = describe(A);
  const before = census(A, dA);
  const idsA = new Set();
  for (let n = 0; n < A.nodeCount; n++) idsA.add(dA.idOf(n));
  console.log(`${a}: ${A.nodeCount} nodes (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  A.nodes = A.edges = null;
  const B = readSnapshot(b);
  const dB = describe(B);
  const after = census(B, dB);
  console.log(`${b}: ${B.nodeCount} nodes`);
  const mb = (x) => (x / 1e6).toFixed(1);
  let totalA = 0;
  let totalB = 0;
  for (const v of before.values()) totalA += v.size;
  for (const v of after.values()) totalB += v.size;
  console.log(`self sizes: ${mb(totalA)} → ${mb(totalB)} MB`);
  const growth = [...after]
    .map(([k, v]) => {
      const o = before.get(k) ?? { count: 0, size: 0 };
      return [k, v.size - o.size, v.count - o.count, v.size, v.count];
    })
    .sort((x, y) => y[1] - x[1]);
  console.log("\nGrowth by class (MB, count):");
  for (const [k, ds, dc, s, c] of growth.slice(0, 30)) console.log(`  ${mb(ds).padStart(8)} MB ${String(dc).padStart(9)}  ${k}  (now ${mb(s)} MB, ${c})`);
  // New objects of the classes that grew most: a few samples each, and what holds them.
  const classes = growth.slice(0, Number(process.env.CLASSES ?? 8)).map((g) => g[0]);
  const samples = [];
  for (const k of classes) {
    const fresh = [];
    for (let n = 0; n < B.nodeCount && fresh.length < 200; n++) if (dB.classOf(n) === k && !idsA.has(dB.idOf(n))) fresh.push(n);
    // The biggest few, and one from the middle.
    fresh.sort((x, y) => dB.sizeOf(y) - dB.sizeOf(x));
    for (const n of [fresh[0], fresh[1], fresh[Math.floor(fresh.length / 2)]]) if (n !== undefined) samples.push([k, n]);
  }
  const paths = pathsTo(B, dB, samples.map((x) => x[1]));
  console.log("\nthree.js render objects by what they draw (new = not in the first snapshot):");
  for (const [k, c] of pathsTo.owners((n) => !idsA.has(dB.idOf(n))).slice(0, 30)) console.log(`  ${String(c).padStart(6)}  ${k}`);
  if (process.env.ORPHANS) {
    const orphans = pathsTo.orphans((n) => !idsA.has(dB.idOf(n)));
    const op = pathsTo(B, dB, orphans.map((x) => x[1]));
    console.log("\nWhat holds the meshes out of the scene that still have render objects:");
    orphans.forEach(([k], i) => console.log(`\n  ${k}:\n      ${op[i]}`));
  }
  console.log("\nWhat holds new objects of those classes:");
  samples.forEach(([k, n], i) => console.log(`\n  ${k} (${dB.sizeOf(n)} bytes):\n      ${paths[i]}`));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
