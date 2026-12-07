"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { springPop } from "./ui/motion";

// The service worker (public/sw.js) runs only in production builds: in
// development it would serve stale code.
const ENABLED = process.env.NODE_ENV === "production";

type List = { pages: string[]; files: string[] };
type Status =
  | { kind: "checking" }
  | { kind: "missing"; missing: number; updating: boolean }
  | { kind: "saving"; done: number; total: number }
  | { kind: "saved" }
  | { kind: "error"; failed?: number };

const loadList = async (): Promise<List> => (await import("./offlineFiles")).offlineFiles();

// Ask the service worker something and get its answers.
const ask = async (type: string, list: List, onMessage: (data: any) => void) => {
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

// Home page button: download everything once, so a game works even if the
// venue's internet drops. After a deploy with new recordings it offers to
// update.
export default function SaveOffline() {
  const [status, setStatus] = useState<Status | null>(null);

  useEffect(() => {
    if (!ENABLED || !("serviceWorker" in navigator)) return;
    let cancelled = false;
    loadList().then((list) =>
      ask("count-missing", list, ({ missing }) => {
        if (cancelled) return;
        const savedBefore = localStorage.getItem("offline-saved") === "true";
        setStatus(missing === 0 ? { kind: "saved" } : { kind: "missing", missing, updating: savedBefore });
      })
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const save = async () => {
    setStatus({ kind: "saving", done: 0, total: 0 });
    const list = await loadList();
    ask("save-all", list, (message) => {
      if (message.type === "progress") setStatus({ kind: "saving", done: message.done, total: message.total });
      else if (message.type === "done" && message.failed === 0) {
        localStorage.setItem("offline-saved", "true");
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
      {status.kind === "saved" && <p>✅ Listo para jugar sin internet</p>}
      {status.kind === "missing" && (
        <button
          onClick={save}
          className="px-5 py-2 rounded-full bg-white border-2 border-violet-100 font-bold text-violet-600 shadow-soft hover:bg-violet-50"
        >
          📥 {status.updating ? `Actualizar para jugar sin internet (${status.missing} archivos nuevos)` : "Guardar para jugar sin internet"}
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
