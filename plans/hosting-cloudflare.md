# Hosting on Cloudflare Workers

Status: live at https://trivia.osoparty.workers.dev since 2026-12-11 (owner's
personal account, `account_id` in `wrangler.jsonc`). The Vercel project
still serves the old address until the owner retires it.

## Why

Vercel's Hobby plan caps deployment storage at 10 GB, and every deployment
carried the whole `public/` (~430 MB: voice clips, models, terrain), so the
cap was reached. Cloudflare's static assets are free, unlimited in requests
and storage, within 20,000 files a version and 25 MiB a file.

## How

- `next.config.js`: `output: "export"`, `images.unoptimized`. Every route
  was already static; nothing else had to change. `next build` writes
  `out/` (4,135 files on 2026-12-11; the largest, a temple model, 2.8 MB).
- `public/_headers`: the old `headers()` rules. Hashed files (`/_next/static`,
  `/models`, `/terrain` except `terrain.json`, `/audio/musica`) are
  immutable for a year; `sw.js` never cached; the rest Cloudflare's default
  (`max-age=0, must-revalidate` with an ETag). `_headers` has no regex, so
  whole folders are named: every file in them must keep its hash in the name.
- `worker/index.ts`: Cloudflare's static files answer a `Range` request with
  200 and the whole file. Safari's `<audio>` (the shared player in
  `useSpeech.ts`) needs 206, so `/audio/*` (not `/audio/musica/`) runs the
  Worker first, which slices the file. Sound effects and music are fetched
  whole and decoded with Web Audio, so they skip the Worker.
- Pages: `/trivia` is `out/trivia.html`, served at `/trivia` with no redirect
  (`html_handling: auto-trailing-slash`), so the service worker's saved
  pages match. `/trivia/` redirects to `/trivia`. Unknown paths get
  `out/404.html` with a 404.
- `npm run serve`: `wrangler dev` on `out/` at port 3001 (`next start`
  refuses an export). The bench (`npm run bench:mapa` without `--url`) serves
  the same way on 3056. Both keep `.env` out of the Worker's bindings
  (`CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV=false`).
- `npm run deploy:cf`: build, then `wrangler deploy`.

## Worker requests (free plan: 100,000 a day; over it, a 429, no fallback)

Only voice clips count. Without the service worker's copy, a clip costs 1–3
requests (Safari probes a range, then reads). A game night (trivia, rosco,
¿Quién soy?, ~300–500 lines with the preloads) is about 1,000–1,500. Saving
the games for offline fetches ~1,800 clips once per device and deploy that
changes them; after that the service worker answers clips and their ranges
from its copy, with no request. A heavy day stays under 10,000.

Checked 2026-12-11 on the live site: all 1,700 game clips fetched 6 at a time
(as the offline save does) came back 200 in 101 s (~1,000 a minute), no
429. On `npm run serve`, the service worker registers, controls the page and
answers a ranged clip request with 206 from the network; both save buttons
count their files. The map (WebGPU, models and terrain streaming) ran at
60 fps from the live URL and from `wrangler dev` (bench, 2026-12-11).

## For the owner

- Deploys: `npm run deploy:cf` (logged in with `npx wrangler login`). To
  deploy on every push to `main`, connect the GitHub repository to the
  `trivia` Worker in the Cloudflare dashboard (Workers Builds; build command
  `npx next build`, deploy command `npx wrangler deploy`; check that its
  Node version can run the project, which asks for Node 26).
- Pushing `main` still builds on Vercel while that project is connected; the
  build is now a static export there too, and Vercel ignores `_headers`
  (long cache lost, the site still works). Retire the Vercel project once the
  new address is in use.
- Saved offline copies and localStorage (records, settings) belong to the
  old address: on the new one, save the games again.
