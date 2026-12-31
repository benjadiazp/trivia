"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { springPop } from "./ui/motion";
import type { OfflineList } from "./offlineFiles";
import { OFFLINE_PAGES, type OfflineGroup } from "./offlinePages";

// The service worker (public/sw.js) runs only in production builds: in
// development it would serve stale code.
const ENABLED = process.env.NODE_ENV === "production";

type Status =
  | { kind: "checking" }
  | { kind: "missing"; missing: number; updating: boolean }
  | { kind: "saving"; done: number; total: number }
  | { kind: "saved" }
  // kept: the copy saved before is still whole.
  | { kind: "error"; failed?: number; kept?: boolean };

const loadList = async (group: OfflineGroup): Promise<OfflineList> => (await import("./offlineFiles")).offlineFiles(group);

// Ask the service worker something and get its answers.
const ask = async (type: string, list: OfflineList, onMessage: (data: any) => void) => {
  const registration = await navigator.serviceWorker.ready;
  const channel = new MessageChannel();
  channel.port1.onmessage = (event) => onMessage(event.data);
  const version = document.documentElement.dataset.version;
  registration.active?.postMessage({ type, list: { ...list, version } }, [channel.port2]);
};

// Whether this device saved the group before: localStorage may not be there.
const savedBefore = (group: OfflineGroup) => {
  try {
    return localStorage.getItem(GROUPS[group].storageKey) === "true";
  } catch {
    return false;
  }
};

// In the layout, so every page registers it.
export function ServiceWorker() {
  useEffect(() => {
    if (!ENABLED || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
    // What an earlier worker saved gets protected from the next visits by this
    // one (public/sw.js takeOver). Asked now, and again when a new worker
    // takes the page: the first one asked may still be the earlier.
    const groups = (Object.keys(GROUPS) as OfflineGroup[])
      .filter(savedBefore)
      .map((group) => ({ group, pages: OFFLINE_PAGES[group] }));
    if (!groups.length) return;
    const takeOver = () =>
      navigator.serviceWorker.ready.then((registration) => registration.active?.postMessage({ type: "take-over", groups }));
    takeOver();
    navigator.serviceWorker.addEventListener("controllerchange", takeOver);
    return () => navigator.serviceWorker.removeEventListener("controllerchange", takeOver);
  }, []);
  return null;
}

// The words for each group's button.
const GROUPS: Record<OfflineGroup, { save: string; update: string; saved: string; storageKey: string }> = {
  juegos: {
    save: "📥 Guardar los juegos para usar sin internet",
    update: "📥 Actualizar los juegos",
    saved: "✅ Juegos listos sin internet",
    storageKey: "offline-saved",
  },
  estudio: {
    save: "📥 Guardar el estudio (genealogía y mapa)",
    update: "📥 Actualizar el estudio",
    saved: "✅ Estudio listo sin internet",
    storageKey: "offline-saved-estudio",
  },
};

// Home page buttons: download the games, or the study tools, once, so they
// work even if the venue's internet drops. After a deploy with new files
// each offers to update.
export default function SaveOffline() {
  if (!ENABLED) return null;
  return (
    <div className="flex flex-wrap justify-center gap-3">
      <SaveGroup group="juegos" />
      <SaveGroup group="estudio" />
    </div>
  );
}

function SaveGroup({ group }: { group: OfflineGroup }) {
  const words = GROUPS[group];
  const [status, setStatus] = useState<Status | null>(null);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    let cancelled = false;
    const count = () =>
      loadList(group).then((list) =>
        ask("count-missing", list, ({ missing }) => {
          if (cancelled) return;
          setStatus((now) =>
            // The answer to a question asked before the host pressed the button.
            now?.kind === "saving"
              ? now
              : missing === 0
                ? { kind: "saved" }
                : { kind: "missing", missing, updating: savedBefore(group) }
          );
        })
      );
    count();
    // Just after a deploy the first answer comes from the earlier worker,
    // which counts less than this one.
    navigator.serviceWorker.addEventListener("controllerchange", count);
    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener("controllerchange", count);
    };
  }, [group]);

  const save = async () => {
    setStatus({ kind: "saving", done: 0, total: 0 });
    const list = await loadList(group);
    ask("save-all", list, (message) => {
      if (message.type === "progress") setStatus({ kind: "saving", done: message.done, total: message.total });
      else if (message.type === "done" && message.failed === 0) {
        localStorage.setItem(words.storageKey, "true");
        setStatus({ kind: "saved" });
      } else if (message.type === "stale") {
        // Open since before a deploy: opened again, it can save today's files.
        location.reload();
      } else setStatus({ kind: "error", failed: message.failed, kept: message.kept });
    });
  };

  if (!status || status.kind === "checking") return null;

  const percent = status.kind === "saving" && status.total ? Math.round((status.done / status.total) * 100) : 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={springPop}
      className="flex flex-col items-center gap-2 text-lg text-ink-soft"
    >
      {status.kind === "saved" && <p>{words.saved}</p>}
      {status.kind === "missing" && (
        <button
          onClick={save}
          className="px-5 py-2 rounded-full bg-white border-2 border-violet-100 font-bold text-violet-600 shadow-soft hover:bg-violet-50"
        >
          {status.updating ? `${words.update} (${status.missing} archivos nuevos)` : words.save}
        </button>
      )}
      {status.kind === "saving" && (
        <>
          <p>Guardando… {percent}%</p>
          <div className="w-72 h-3 rounded-full bg-violet-100 overflow-hidden">
            <div className="h-full bg-violet-500 transition-[width]" style={{ width: `${percent}%` }} />
          </div>
        </>
      )}
      {status.kind === "error" && (
        <>
          <button
            onClick={save}
            className="px-5 py-2 rounded-full bg-white border-2 border-rose-100 font-bold text-rose-600 shadow-soft hover:bg-rose-50"
          >
            ⚠️ {status.failed ? `No se pudieron guardar ${status.failed} archivos.` : "No se pudo guardar."} Reintentar
          </button>
          {/* Otherwise the host can't tell whether there is still something to play with. */}
          {status.kept && <p>Lo que ya estaba guardado sigue sirviendo.</p>}
        </>
      )}
    </motion.div>
  );
}
