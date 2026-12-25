// Asks once more for a script of the page that failed to arrive.
//
// Next starts a page only when every script named in its HTML has run, and it
// never asks again for one that failed: the page then stays as it was drawn,
// its buttons dead, with no error anywhere. Chrome did that in about 1 of 40
// openings of a busy test browser on 2026-12-24: the service worker answered
// every script well and the browser lost several of the answers; the same
// files came whole a moment later (plans/estudio/performance.md, "An opening
// that never starts"). A phone's network can drop one just as well.
//
// Inline, because it must work when the page's scripts don't. It leaves alone
// the scripts that Next adds itself later (they have an `onerror` of their
// own, and are retried there), and asks at most three times, further apart
// each time. Running one twice is harmless: the runtime skips what it has.
//
// It asks past the browser's cache first: a "not found" in /_next/static/ (a
// deploy half way) is kept for a year like the scripts themselves
// (public/_headers), and then not even a reload brought the page back.
//
// React puts the scripts' tags and the stylesheets before this one, and it
// waits for the stylesheets: a script can fail before anyone listens. So once
// the window has loaded, a page that hasn't started asks for them all.
const SCRIPT = `(function(){var n={},w=[0,500,3000];
function ours(t){return t&&t.tagName==="SCRIPT"&&!t.onerror&&!t.noModule&&(t.getAttribute("src")||"").indexOf("/_next/static/")===0}
function ask(u){var k=n[u]||0;if(k>=w.length)return;n[u]=k+1;setTimeout(function(){function add(){var s=document.createElement("script");s.async=true;s.src=u;document.head.appendChild(s)}fetch(u,{cache:"reload"}).then(function(r){return r.blob()}).then(add,add)},w[k])}
window.addEventListener("error",function(e){if(ours(e.target))ask(e.target.getAttribute("src"))},true);
window.addEventListener("load",function(){setTimeout(function(){if(window.next)return;[].slice.call(document.scripts).filter(ours).forEach(function(t){var u=t.getAttribute("src");if(!n[u])ask(u)})},1000)})})()`;

export default function ScriptRetry() {
  return <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />;
}
