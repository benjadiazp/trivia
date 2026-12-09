import { preview } from './preview.mjs';
import { network } from './net.mjs';
const [key, jpg, out, crop] = process.argv.slice(2);
const n = network(key); const lines = {}; n.segs.forEach((s, i) => { lines[s.path + (s.main ? 'M' : '')] = s.pts; });
await preview(key, jpg, lines, out, crop ? crop.split(',').map(Number) : null);
