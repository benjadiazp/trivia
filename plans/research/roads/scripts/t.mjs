import { route, simplify, network } from './net.mjs';
for (const k of ['B10', 'B13', 'B2', 'B4', 'B3', 'B2i']) { const n = network(k); console.log(k, n.segs.length, n.nodes.length); }
const r = route('B10', ['jerusalen', 'jerico']); console.log(r.warn, JSON.stringify(simplify(r.line)));
