# Performance tools (plans/performance-assessment.md)

Written for the assessment of 2026-12-10; package 0 of that plan folds them
into `npm run bench:mapa`. Serve a production build first
(`MAP_SOURCEMAPS=1 npm run build`, `node node_modules/next/dist/bin/next start -p 3057`),
then run them from the repo root (results go to /tmp/bench-map-perf-*):

- `node scripts/bench-map/perf/firstminute.mjs --url http://localhost:3057 [--orbit]`
  then `node scripts/bench-map/perf/fmshow.mjs /tmp/bench-map-perf-firstminute.json`:
  the first 60 s after opening, cold and warm.
- `probe.mjs --view calle|1km|mediterraneo|patios|babilonia|tormenta|historia|gabaon`,
  then `show.mjs <json>`: GPU passes, CPU per drawn object, JS profile,
  allocations, every GPU texture and buffer, pipelines.
- `hitch.mjs --view storm|story|gabaon|year|fly`: the freeze after an action.
- `load.mjs --net none|4g|slow`: load timings.
- `chunks.mjs .next/static/chunks`, `assets.mjs public <dirs>`, `glb.mjs public/models`,
  `lodtris.mjs public/models`: bundle and asset sizes.
- `resolve.mjs`, `charpos.mjs chunk.js:pos`, `stacks.mjs`: names through source maps.
- `matrix.sh`: the bench matrix (zsh).
