"use client";

import { useEffect, useRef } from "react";

// The page's own scripts can fail to arrive (one is enough: Next then waits
// for it for ever, with no error), and «Cargando el mapa…» would stay for
// good, since everything that could say so is in those scripts. So this is a
// small script inside the page itself (plans/estudio/performance.md, "An
// opening that never starts").
//
// The wait counts from the window's load event, not from the start: the
// browser holds that event back until every script of the page has arrived and
// run, or failed. A slow download, however long, therefore never brings the
// message; after it, a page that works starts in moments.
const WAIT_MS = 15000;
const ID = "mapa-no-arranca";
// (Old syntax on purpose: it must run even where the app's scripts can't.)
const SCRIPT = `(function(){var b=document.getElementById("${ID}");if(!b)return;b.querySelector("button").onclick=function(){location.reload()};function w(){setTimeout(function(){if(!b.dataset.started)b.hidden=false},${WAIT_MS})}if(document.readyState==="complete")w();else window.addEventListener("load",w)})()`;

export default function StartLimit() {
  const box = useRef<HTMLDivElement>(null);
  // An effect runs only once the app has started: the limit is over, and the
  // message goes if the start came later than it.
  useEffect(() => {
    if (!box.current) return;
    box.current.dataset.started = "true";
    box.current.hidden = true;
  }, []);
  return (
    <>
      {/* suppressHydrationWarning: the script may have shown it before React arrives. */}
      <div ref={box} id={ID} hidden suppressHydrationWarning role="alert" className="pointer-events-none fixed inset-0 z-20 grid place-items-center p-8 text-center [&[hidden]]:hidden">
        <div className="card pointer-events-auto p-6 max-w-xl text-xl font-semibold text-ink">
          <p>No se pudo cargar el mapa. Vuelve a cargar la página; si sigue igual, revisa la conexión a internet.</p>
          <button type="button" className="mt-4 min-h-11 px-6 rounded-xl bg-violet-600 font-display font-bold text-white hover:bg-violet-700">
            Volver a cargar
          </button>
        </div>
      </div>
      {/* Plain text in the browser: React doesn't run scripts it adds itself, and warns about them (Next's guide "Preventing flash"). */}
      <script type={typeof window === "undefined" ? "text/javascript" : "text/plain"} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: SCRIPT }} />
    </>
  );
}
