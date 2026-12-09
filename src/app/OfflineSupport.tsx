"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { springPop } from "./ui/motion";
import type { OfflineGroup, OfflineList } from "./offlineFiles";

// The service worker (public/sw.js) runs only in production builds: in
// development it would serve stale code.
const ENABLED = process.env.NODE_ENV === "production";

type Status =
  | { kind: "checking" }
  | { kind: "missing"; missing: number; updating: boolean }
  | { kind: "saving"; done: number; total: number }
  | { kind: "saved" }
  | { kind: "error"; failed?: number };

const loadList = async (group: OfflineGroup): Promise<OfflineList> => (await import("./offlineFiles")).offlineFiles(group);

// Ask the service worker something and get its answers.
const ask = async (type: string, list: OfflineList, onMessage: (data: any) => void) => {
  const registration = await navigator.serviceWorker.ready;
  const channel = new MessageChannel();
  channel.port1.onmessage = (event) => onMessage(event.data);
  registration.active?.postMessage({ type, list }, [channel.port2]);
};

// In the layout, so every page registers it.
export function ServiceWorker() {
  useEffect(() => {
    if (!ENABLED || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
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
    loadList(group).then((list) =>
      ask("count-missing", list, ({ missing }) => {
        if (cancelled) return;
        const savedBefore = localStorage.getItem(words.storageKey) === "true";
        setStatus(missing === 0 ? { kind: "saved" } : { kind: "missing", missing, updating: savedBefore });
      })
    );
    return () => {
      cancelled = true;
    };
  }, [group, words.storageKey]);

  const save = async () => {
    setStatus({ kind: "saving", done: 0, total: 0 });
    const list = await loadList(group);
    ask("save-all", list, (message) => {
      if (message.type === "progress") setStatus({ kind: "saving", done: message.done, total: message.total });
      else if (message.type === "done" && message.failed === 0) {
        localStorage.setItem(words.storageKey, "true");
        setStatus({ kind: "saved" });
      } else setStatus({ kind: "error", failed: message.failed });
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
        <button
          onClick={save}
          className="px-5 py-2 rounded-full bg-white border-2 border-rose-100 font-bold text-rose-600 shadow-soft hover:bg-rose-50"
        >
          ⚠️ {status.failed ? `No se pudieron guardar ${status.failed} archivos.` : "No se pudo guardar."} Reintentar
        </button>
      )}
    </motion.div>
  );
}
