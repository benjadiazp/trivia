import { readSvg } from '/private/tmp/claude-501/s/778075392028/scratchpad/research/roads/scripts/svglib.mjs';
const { styles, paths } = readSvg(process.argv[2]);
const agg = {};
for (const p of paths) { const st = styles[p.cls] || {}; if (!st.fill || st.fill === 'none') continue;
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9,n=0; for (const sp of p.pts) for (const [x,y] of sp) {x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);n++;}
  const a = agg[p.cls] ||= { n: 0, maxA: 0, pts: 0, fill: st.fill, op: st['fill-opacity']||st.opacity||'' }; a.n++; a.pts+=n; a.maxA = Math.max(a.maxA, (x1-x0)*(y1-y0)); }
for (const [c,a] of Object.entries(agg)) if (a.maxA>4) console.log(c, a.n, 'maxBBox', a.maxA.toFixed(0), 'pts', a.pts, a.fill, a.op);
