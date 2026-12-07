// Checks that every prize photo listed in src/data/prizes.ts exists.
// Usage: node scripts/check-prizes.mjs
import { existsSync, readFileSync, statSync } from "fs";

const source = readFileSync(new URL("../src/data/prizes.ts", import.meta.url), "utf8");
const perAnimal = Number(source.match(/PHOTOS_PER_ANIMAL = (\d+)/)[1]);
const slugs = [...source.matchAll(/slug: "([^"]+)"/g)].map((m) => m[1]);

let missing = 0;
let tooBig = 0;
for (const slug of slugs) {
  for (let i = 1; i <= perAnimal; i++) {
    const file = `public/prizes/${slug}/${String(i).padStart(2, "0")}.webp`;
    if (!existsSync(file)) {
      console.log(`missing  ${file}`);
      missing++;
    } else if (statSync(file).size > 300 * 1024) {
      console.log(`too big  ${file} (${Math.round(statSync(file).size / 1024)} KB)`);
      tooBig++;
    }
  }
}
const total = slugs.length * perAnimal;
console.log(`${total - missing}/${total} photos present, ${tooBig} over 300 KB`);
process.exit(missing || tooBig ? 1 : 0);
