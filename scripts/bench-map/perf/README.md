# Performance tools (plans/performance-assessment.md)

Run them through the bench, which serves the production build on its own
port (or `--url`), runs each tool in a process of its own and writes the JSON
and a markdown summary to `bench/results/`. Every tool's Chrome is Chrome for
Testing (`../chrome.mjs` `chromePath()`: `$BENCH_CHROME`, else
`~/.cache/chrome-for-testing`; `npm run bench:chrome` installs or updates it),
never `/Applications/Google Chrome.app`, so the owner's Chrome opens while a
bench runs.

- `npm run bench:mapa -- --first-minute [--orbit] [--runs 2]`: the first 60 s
  after opening, cold then warm (frames over 100 ms after the first picture,
  over 50 ms in its first 10 s, pipelines, what ran in the long frames).
- `npm run bench:mapa -- --hitch storm,story,cine,year,new-era,fly,gabaon`:
  the freeze after an action, from a settled map.
- `npm run bench:mapa -- --probe calle,1km,mediterraneo,patios,babilonia,tormenta,historia,gabaon`:
  GPU passes, CPU per drawn object, JS profile, allocations, every GPU texture
  and buffer, pipelines.
- `npm run bench:mapa -- --load none,4g,slow`: load timings, throttled network.
- `--phone` on any of them (and on the frame scenarios): a proxy for the
  iPhone 17, 402×874 at 3×, touch, `?memoria=baja`, the CPU slowed 4×
  (`--throttle N`), the map's dynamic resolution.
- `--memoria baja`, `--params "post=0"`, `--wait-quiet`. (WebGPU only: the
  map has had no WebGL path since 2026-12-11.)

Scripts are named through source maps when the build has them:
`MAP_SOURCEMAPS=1 npm run build`, or `MAP_PROFILE=1 npm run build` for an
unminified profiling build. With that one, `--probe` and `--profile` also list
the lines where the busiest functions, and those named `render`, spend their
own time. `--timers` (with `--first-minute` or `--hitch`) lists the
`setTimeout` callbacks of 5 ms and more with who set them. For a build served from another directory with
`--url`, pass `--build-dir <its project dir>`.

`poses.mjs`, `towns.mjs`, `shots.mjs`, `probe.mjs` and the bench pose the camera
with `../camera.mjs`: `await B.pose(...)` waits until the town and the tiles
under it are in, poses again, and says `settled: false` when that took over 2
minutes.

The tools also run alone (`node scripts/bench-map/perf/hitch.mjs --url … --view storm`).
`fmshow.mjs <json>` and `show.mjs <json>` print a saved run again;
`chunks.mjs .next/static/chunks`, `assets.mjs public <dirs>`, `glb.mjs public/models`,
`lodtris.mjs public/models`: bundle and asset sizes;
`resolve.mjs`, `charpos.mjs chunk.js:pos`, `stacks.mjs`: names through source maps;
`matrix.sh`: the bench matrix (zsh; on Windows `bash matrix.sh` in Git Bash).
