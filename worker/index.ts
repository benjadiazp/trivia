// The Cloudflare Worker in front of the static site (wrangler.jsonc). It runs
// only for the voice clips (/audio/*, not /audio/musica/): every other file
// is served by Cloudflare straight from out/, free and without a Worker
// request (the free plan allows 100,000 Worker requests a day).
//
// Why it exists: Cloudflare's static files ignore the Range header and
// always answer 200 with the whole file. Safari's <audio> asks for byte
// ranges and won't play a recording without a 206 answer, so every clip
// would fall back to the browser voice. The sound effects and the music are
// fetched whole and decoded (src/app/sfx.ts, estudio/mapa/score.ts), so they
// don't need this. public/sw.js does the same slicing for saved copies.

interface Env {
  ASSETS: { fetch: (request: Request) => Promise<Response> };
}

// Clips named with a hash of their content (.<10 hex>.mp3) never change.
// The voice clips are named by their text, not their bytes (a clip recorded
// again keeps its name), so they keep Cloudflare's revalidating default.
const IMMUTABLE = /\.[0-9a-f]{10}\.mp3$/;

const withHeaders = (response: Response, url: URL, extra: Record<string, string> = {}) => {
  const headers = new Headers(response.headers);
  headers.set("Accept-Ranges", "bytes");
  if (response.ok && IMMUTABLE.test(url.pathname)) headers.set("Cache-Control", "public, max-age=31536000, immutable");
  for (const [key, value] of Object.entries(extra)) headers.set(key, value);
  return headers;
};

const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const range = request.headers.get("Range");
    // The whole file, asked without the range (with If-None-Match kept, so
    // an unchanged clip still answers 304).
    const plain = new Headers(request.headers);
    plain.delete("Range");
    if (range) {
      // A partial answer must come from the current file, not a 304.
      plain.delete("If-None-Match");
      plain.delete("If-Modified-Since");
    }
    const head = request.method === "HEAD";
    const match = range && /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    const partial = match && !(match[1] === "" && match[2] === "");
    // A HEAD with a range still needs the file's size: asked as a GET.
    const response = await env.ASSETS.fetch(new Request(request.url, { method: partial && head ? "GET" : request.method, headers: plain }));
    if (!partial || response.status !== 200) {
      return new Response(head ? null : response.body, { status: response.status, statusText: response.statusText, headers: withHeaders(response, url) });
    }

    // Clips are small (tens of kB), so reading one whole is cheap.
    const body = await response.arrayBuffer();
    const size = body.byteLength;
    // "bytes=-500": the last 500 bytes. "bytes=100-": from 100 to the end.
    let start = match[1] === "" ? size - Number(match[2]) : Number(match[1]);
    let end = match[1] !== "" && match[2] !== "" ? Number(match[2]) : size - 1;
    start = Math.max(0, start);
    end = Math.min(end, size - 1);
    if (start > end) {
      return new Response(null, { status: 416, headers: withHeaders(response, url, { "Content-Range": `bytes */${size}`, "Content-Length": "0" }) });
    }
    const headers = withHeaders(response, url, {
      "Content-Range": `bytes ${start}-${end}/${size}`,
      "Content-Length": String(end - start + 1),
    });
    return new Response(head ? null : body.slice(start, end + 1), { status: 206, headers });
  },
};

export default worker;
