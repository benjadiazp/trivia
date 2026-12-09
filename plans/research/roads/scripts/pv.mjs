import fs from 'node:fs';
import { preview } from './preview.mjs';
const [key, jpg, out, ids, crop] = process.argv.slice(2);
const R = JSON.parse(fs.readFileSync('../roads.json')).roads;
const lines = Object.fromEntries(ids.split(',').map(id => [id, R.find(r => r.id === id).points]));
await preview(key, jpg, lines, out, crop ? crop.split(',').map(Number) : null);
