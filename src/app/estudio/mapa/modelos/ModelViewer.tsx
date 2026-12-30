"use client";

// The page around viewer.ts: the list of models, the scene's objects, and
// the controls. For development: looking at a model at each level of
// detail, playing its animations, and building small scenes to try things
// before they go on the map.
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import useKeyboard from "../../../useKeyboard";
import type { SavedScene, Viewer, ViewerState } from "../viewer";
import type { PathKey, Shot } from "../cinema";

type Item = { id: string; kind: string; source: "meshy" | "code"; meters: number[] };
const SAVED_KEY = "mapa-escenas-prueba";

const ANIMALS = /^(donkey|sheep|goat|camel|ox|elephant|giraffe|zebra|bear|ostrich|horse|deer|whale|dolphin|lion|cattle|cow|dog|leopard|wolf|eagle|dove|raven|fish|snake|bird)/;
const PLANTS = /^(date-palm|olive-tree|cedar|acacia|sycamore|tamarisk|shrub|papyrus|grapevine|oak|terebinth|juniper|poplar|fig|pine|reed)/;
// The list's groups, from the id and the size (the data's kinds only say prop or hero).
const group = (i: Item) => {
  const id = i.id;
  if (id.startsWith("prueba:")) return "Pruebas";
  if (i.kind === "hero") return "Grandes edificios";
  if (/^(soldier|centurion)/.test(id)) return "Soldados";
  if (ANIMALS.test(id)) return "Animales";
  if (PLANTS.test(id)) return "Árboles y plantas";
  if (/^house-|^insula|^villa|-house$/.test(id)) return "Casas";
  if (/^(rubble|house-shell|wall-stub)/.test(id)) return "Ruinas";
  if (/^(wall|city-gate|gate|tower)/.test(id)) return "Murallas";
  if (/(boat|ship)/.test(id)) return "Barcos";
  const [w, h, d] = i.meters;
  if (h > 0.9 && h < 2.4 && w < 1.8 && d < 1.8) return "Personas";
  return "Objetos";
};

const fmtBytes = (b: number | null) => (b == null ? "—" : b > 1e6 ? `${(b / 1e6).toFixed(2)} MB` : `${Math.round(b / 1e3)} kB`);

function readSaved(): Record<string, SavedScene> {
  try {
    return JSON.parse(localStorage.getItem(SAVED_KEY) ?? "{}");
  } catch {
    return {};
  }
}

export default function ModelViewer() {
  const holder = useRef<HTMLDivElement>(null);
  const [v, setViewer] = useState<Viewer | null>(null);
  const [catalogue, setCatalogue] = useState<Item[]>([]);
  const [state, setState] = useState<ViewerState | null>(null);
  const [mode, setMode] = useState<"model" | "scene">("model");
  const [query, setQuery] = useState("");
  const [current, setCurrent] = useState<string | null>(null);
  const [level, setLevel] = useState(0);
  const [gizmo, setGizmo] = useState<"translate" | "rotate" | "scale">("translate");
  const [flags, setFlags] = useState({ wire: false, box: false, human: false, grid: true, playing: true });
  const [speed, setSpeed] = useState(1);
  const [hour, setHour] = useState(15);
  const [wallTime, setWallTime] = useState(-1);
  const [json, setJson] = useState("");
  const [saved, setSaved] = useState<Record<string, SavedScene>>({});
  const [name, setName] = useState("");
  const [failure, setFailure] = useState<"gpu" | "load" | null>(null);
  // Camera keyframes for a story's shot: a path through them (cinema.ts).
  const [keys, setKeys] = useState<PathKey[]>([]);
  const [filmOn, setFilmOn] = useState(false);
  const [shotJson, setShotJson] = useState("");
  // The path as a story carries it (journeys.json `scene.shots`): metres
  // from the step's place, which is the middle of this scene.
  const pathShots = (): Shot[] => [{ kind: "path", at: 0, keys }];

  useEffect(() => {
    const left = new AbortController();
    const debug = window as unknown as { visor?: Viewer };
    let made: Viewer | null = null;
    // three.js only in the browser.
    import("../viewer").then(async ({ createViewer, CATALOGUE, TEST_WALL }) => {
      if (left.signal.aborted || !holder.current) return;
      const v = await createViewer(holder.current, setState, left.signal);
      if (left.signal.aborted) return;
      if (!v) return setFailure("gpu");
      made = v;
      setViewer(v);
      debug.visor = v;
      setCatalogue([{ id: TEST_WALL, kind: "prueba", source: "code", meters: [20, 6, 2] }, ...CATALOGUE]);
      const first = new URLSearchParams(window.location.search).get("m") ?? "israelite-man";
      setCurrent(first);
      void v.show(first, 0);
    }).catch((error: unknown) => {
      if (left.signal.aborted) return;
      console.error("Model viewer startup failed", error);
      setFailure("load");
    });
    // Saved scenes live in this browser only.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from localStorage after mounting
    setSaved(readSaved());
    return () => {
      left.abort();
      if (debug.visor === made) delete debug.visor;
    };
  }, []);

  useEffect(() => v?.setEditing(mode === "scene"), [v, mode]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const items = catalogue.filter((i) => !q || i.id.includes(q) || i.kind.includes(q));
    const groups = new Map<string, Item[]>();
    for (const i of items) {
      const g = group(i);
      groups.set(g, [...(groups.get(g) ?? []), i]);
    }
    return [...groups.entries()];
  }, [catalogue, query]);
  const flat = useMemo(() => list.flatMap(([, items]) => items), [list]);

  const pick = (id: string) => {
    if (!v) return;
    setCurrent(id);
    if (mode === "model") {
      v.show(id, level);
      window.history.replaceState(null, "", `?m=${encodeURIComponent(id)}`);
    } else v.add(id, { level, position: v.spot() });
  };

  const sel = state?.objects.find((o) => o.uid === state.selected) ?? null;
  const toggle = (k: keyof typeof flags) => {
    const on = !flags[k];
    setFlags({ ...flags, [k]: on });
    if (!v) return;
    if (k === "wire") v.setWireframe(on);
    if (k === "box") v.setBounds(on);
    if (k === "human") v.setHuman(on);
    if (k === "grid") v.setGrid(on);
    if (k === "playing") v.setPlaying(on);
  };
  const chooseLevel = (l: number) => {
    setLevel(l);
    if (sel) v?.setLevel(sel.uid, l);
  };
  const chooseGizmo = (g: typeof gizmo) => {
    setGizmo(g);
    v?.setGizmo(g);
  };
  const step = (d: number) => {
    const i = flat.findIndex((x) => x.id === current);
    const next = flat[(i + d + flat.length) % flat.length];
    if (next) pick(next.id);
  };

  useKeyboard((key) => {
    if (!v) return false;
    if (key === "1" || key === "2" || key === "3") return chooseLevel(Number(key) - 1), true;
    if (key === "w") return chooseGizmo("translate"), true;
    if (key === "e") return chooseGizmo("rotate"), true;
    if (key === "r") return chooseGizmo("scale"), true;
    if (key === "f") return v.focus(), true;
    if (key === "b") return toggle("box"), true;
    if (key === "h") return toggle("human"), true;
    if (key === "x") return toggle("wire"), true;
    if (key === " ") return toggle("playing"), true;
    if (mode === "model" && (key === "arrowdown" || key === "j")) return step(1), true;
    if (mode === "model" && (key === "arrowup" || key === "k")) return step(-1), true;
    if (mode === "scene" && sel && (key === "delete" || key === "backspace")) return v.remove(sel.uid), true;
    if (mode === "scene" && sel && key === "d") return v.duplicate(sel.uid), true;
    return false;
  });

  const button = (on: boolean) => `rounded-lg px-2.5 py-1 text-sm font-semibold ${on ? "bg-violet-600 text-white" : "bg-white/70 text-violet-900 hover:bg-white"}`;
  const meta = catalogue.find((c) => c.id === sel?.model);

  return (
    <div className="fixed inset-0 flex bg-stone-200 text-stone-900">
      <aside className="flex w-64 shrink-0 flex-col gap-2 overflow-hidden border-r border-stone-300 bg-stone-100 p-3 pt-20">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-bold text-violet-800">Modelos</h1>
          <Link href="/estudio/mapa?depurar" className="text-sm font-semibold text-violet-700 hover:underline">
            Al mapa
          </Link>
        </div>
        <div className="flex gap-1">
          <button className={button(mode === "model")} onClick={() => setMode("model")}>
            Ver uno
          </button>
          <button className={button(mode === "scene")} onClick={() => setMode("scene")}>
            Escena
          </button>
        </div>
        <p className="text-xs text-stone-600">{mode === "model" ? "Elige un modelo para verlo solo (↑ ↓ para pasar)." : "Cada modelo que elijas se añade a la escena, donde mira la cámara."}</p>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar…" className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-sm" />
        <div className="-mx-1 flex-1 overflow-y-auto px-1">
          {list.map(([g, items]) => (
            <div key={g} className="mb-2">
              <div className="sticky top-0 bg-stone-100 py-0.5 text-xs font-bold uppercase tracking-wide text-stone-500">
                {g} · {items.length}
              </div>
              {items.map((i) => (
                <button key={i.id} onClick={() => pick(i.id)} className={`block w-full truncate rounded px-1.5 py-0.5 text-left text-sm ${current === i.id ? "bg-violet-200 font-semibold" : "hover:bg-stone-200"}`} title={`${i.id} · ${i.meters.map((m) => m.toFixed(1)).join(" × ")} m · ${i.source === "meshy" ? "Meshy" : "código"}`}>
                  {i.id}
                  {i.source === "code" && <span className="ml-1 text-[10px] text-stone-400">código</span>}
                </button>
              ))}
            </div>
          ))}
        </div>
      </aside>

      <main className="relative flex-1">
        <div ref={holder} className="absolute inset-0" />
        {failure && (
          <p className="absolute inset-0 grid place-items-center text-lg text-ink">
            {failure === "gpu" ? "Este navegador no tiene WebGPU: los modelos se ven solo con él, como el mapa." : "No se pudo abrir el visor de modelos. Vuelve a cargar la página."}
          </p>
        )}
        <div className="pointer-events-none absolute right-3 top-3 rounded-lg bg-black/60 px-2 py-1 font-mono text-xs text-white">
          {state ? `${state.fps} fps · ${state.draws} draws · ${(state.triangles / 1000).toFixed(1)}k tris${state.loading ? " · cargando…" : ""}` : "cargando…"}
          {state?.error && <div className="text-red-300">{state.error}</div>}
        </div>
        <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg bg-black/50 px-2 py-1 text-xs text-white">1 2 3 detalle · W E R mover/girar/escalar · F encuadrar · B caja · H persona · X alambre · espacio pausa{mode === "scene" ? " · D duplicar · Supr quitar" : ""}</div>
      </main>

      <aside className="flex w-72 shrink-0 flex-col gap-3 overflow-y-auto border-l border-stone-300 bg-stone-100 p-3 text-sm">
        <section>
          <h2 className="font-bold text-violet-800">{sel ? sel.model : "Nada elegido"}</h2>
          {sel && (
            <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 font-mono text-xs">
              <dt>medida</dt>
              <dd>{state?.size?.map((s) => s.toFixed(2)).join(" × ")} m</dd>
              <dt>esperada</dt>
              <dd>{meta?.meters.map((s) => s.toFixed(2)).join(" × ")} m</dd>
              <dt>triángulos</dt>
              <dd>{sel.tris.toLocaleString("es")}</dd>
              <dt>archivo</dt>
              <dd>{fmtBytes(sel.bytes)}</dd>
              <dt>origen</dt>
              <dd>{meta?.source === "meshy" ? "Meshy" : "código"}</dd>
            </dl>
          )}
          <div className="mt-2 flex items-center gap-1">
            <span className="mr-1 text-xs text-stone-500">Detalle</span>
            {[0, 1, 2].map((l) => (
              <button key={l} className={button((sel?.level ?? level) === l)} onClick={() => chooseLevel(l)}>
                {l === 0 ? "Alto" : l === 1 ? "Medio" : "Bajo"}
              </button>
            ))}
          </div>
        </section>

        <section>
          <h3 className="text-xs font-bold uppercase text-stone-500">Animación</h3>
          {sel && sel.clips.length ? (
            <>
              <select value={sel.clip ?? ""} onChange={(e) => v?.setClip(sel.uid, e.target.value || null)} className="mt-1 w-full rounded border border-stone-300 bg-white px-1 py-0.5">
                <option value="">(quieto)</option>
                {sel.clips.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <div className="mt-1 flex items-center gap-2">
                <button className={button(flags.playing)} onClick={() => toggle("playing")}>
                  {flags.playing ? "Pausa" : "Seguir"}
                </button>
                <input
                  type="range"
                  min={0.1}
                  max={2}
                  step={0.05}
                  value={speed}
                  onChange={(e) => {
                    setSpeed(+e.target.value);
                    v?.setSpeed(+e.target.value);
                  }}
                  className="flex-1"
                />
                <span className="w-10 text-right font-mono text-xs">{speed.toFixed(2)}×</span>
              </div>
            </>
          ) : (
            <p className="text-xs text-stone-500">Este modelo no trae animaciones.</p>
          )}
        </section>

        <section className="flex flex-wrap gap-1">
          {(
            [
              ["box", "Caja"],
              ["human", "Persona 1,75 m"],
              ["wire", "Alambre"],
              ["grid", "Cuadrícula"],
            ] as const
          ).map(([k, label]) => (
            <button key={k} className={button(flags[k])} onClick={() => toggle(k)}>
              {label}
            </button>
          ))}
          <button className={button(false)} onClick={() => v?.focus()}>
            Encuadrar
          </button>
        </section>

        <section>
          <h3 className="text-xs font-bold uppercase text-stone-500">Hora</h3>
          <label className="flex items-center gap-2 text-xs">
            <span className="w-12 tabular-nums">
              {String(Math.floor(hour)).padStart(2, "0")}:{String(Math.floor((hour % 1) * 60)).padStart(2, "0")}
            </span>
            <input
              type="range"
              min={0}
              max={24}
              step={0.25}
              value={hour}
              onChange={(e) => {
                setHour(+e.target.value);
                v?.setHour(+e.target.value);
              }}
              className="flex-1"
              aria-label="Hora del día"
            />
          </label>
        </section>

        {mode === "scene" && (
          <>
            <section>
              <h3 className="text-xs font-bold uppercase text-stone-500">Escena · {state?.objects.length ?? 0}</h3>
              <div className="mt-1 flex gap-1">
                {(
                  [
                    ["translate", "Mover"],
                    ["rotate", "Girar"],
                    ["scale", "Escalar"],
                  ] as const
                ).map(([g, label]) => (
                  <button key={g} className={button(gizmo === g)} onClick={() => chooseGizmo(g)}>
                    {label}
                  </button>
                ))}
              </div>
              <ul className="mt-1 max-h-48 overflow-y-auto">
                {state?.objects.map((o) => (
                  <li key={o.uid} className={`flex items-center gap-1 rounded px-1 ${o.uid === state.selected ? "bg-violet-200" : ""}`}>
                    <button className="flex-1 truncate text-left" onClick={() => v?.select(o.uid)}>
                      {o.model}
                    </button>
                    <button className="text-xs text-stone-500 hover:text-violet-700" onClick={() => v?.duplicate(o.uid)} title="Duplicar">
                      ⧉
                    </button>
                    <button className="text-xs text-stone-500 hover:text-red-600" onClick={() => v?.remove(o.uid)} title="Quitar">
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
              <button className="mt-1 text-xs text-red-700 hover:underline" onClick={() => v?.clear()}>
                Vaciar la escena
              </button>
            </section>

            {state?.objects.some((o) => o.model === "prueba:muro") && (
              <section>
                <h3 className="text-xs font-bold uppercase text-stone-500">Derrumbe del muro</h3>
                <input
                  type="range"
                  min={-1}
                  max={10}
                  step={0.05}
                  value={wallTime}
                  onChange={(e) => {
                    setWallTime(+e.target.value);
                    v?.setWallTime(+e.target.value);
                  }}
                  className="w-full"
                />
                <div className="font-mono text-xs">{wallTime < 0 ? "en pie" : `${wallTime.toFixed(2)} s después`}</div>
              </section>
            )}

            <section>
              <h3 className="text-xs font-bold uppercase text-stone-500">Tomas de cámara · {keys.length}</h3>
              <div className="mt-1 flex flex-wrap gap-1">
                <button
                  className={button(false)}
                  disabled={!v}
                  onClick={() => setKeys((k) => [...k, v!.cameraKey(k.length ? k[k.length - 1].t + 2 : 0)])}
                  title="Guarda la vista de ahora como toma, 2 s después de la anterior"
                >
                  Añadir toma
                </button>
                <button
                  className={button(filmOn)}
                  disabled={!v || keys.length < 2}
                  onClick={() => {
                    if (filmOn) return v?.stopShots();
                    setFilmOn(true);
                    v!.playShots(pathShots()).then(() => setFilmOn(false));
                  }}
                >
                  {filmOn ? "Detener" : "Reproducir"}
                </button>
                <button className={button(false)} disabled={!keys.length} onClick={() => setShotJson(JSON.stringify(pathShots()))}>
                  Exportar JSON
                </button>
              </div>
              <ul className="mt-1 max-h-40 overflow-y-auto">
                {keys.map((k, i) => (
                  <li key={i} className="flex items-center gap-1 text-xs">
                    <input
                      type="number"
                      step={0.5}
                      min={0}
                      value={k.t}
                      onChange={(e) => setKeys((all) => all.map((x, j) => (j === i ? { ...x, t: +e.target.value } : x)))}
                      className="w-14 rounded border border-stone-300 bg-white px-1"
                      aria-label="Segundo de la toma"
                    />
                    <span className="text-stone-500">s</span>
                    <button className="flex-1 truncate text-left text-violet-800 hover:underline" onClick={() => v?.goToKey(k)}>
                      ({k.pos.map((x) => x.toFixed(0)).join(", ")}) · {k.fov}°
                    </button>
                    <button className="text-stone-500 hover:text-red-600" onClick={() => setKeys((all) => all.filter((_, j) => j !== i))} title="Quitar">
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
              {keys.some((k, i) => i > 0 && k.t <= keys[i - 1].t) && <p className="text-xs text-red-700">Los segundos deben ir en aumento.</p>}
              {shotJson && <textarea readOnly value={shotJson} rows={4} className="mt-1 w-full rounded border border-stone-300 bg-white p-1 font-mono text-[10px]" onFocus={(e) => e.target.select()} />}
            </section>

            <section>
              <h3 className="text-xs font-bold uppercase text-stone-500">Guardar</h3>
              <div className="mt-1 flex gap-1">
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre" className="min-w-0 flex-1 rounded border border-stone-300 bg-white px-1 py-0.5" />
                <button
                  className={button(false)}
                  disabled={!name.trim() || !v}
                  onClick={() => {
                    const next = { ...readSaved(), [name.trim()]: v!.save() };
                    localStorage.setItem(SAVED_KEY, JSON.stringify(next));
                    setSaved(next);
                  }}
                >
                  Guardar
                </button>
              </div>
              <ul className="mt-1">
                {Object.keys(saved).map((n) => (
                  <li key={n} className="flex items-center gap-1">
                    <button className="flex-1 truncate text-left text-violet-800 hover:underline" onClick={() => v?.load(saved[n])}>
                      {n}
                    </button>
                    <button
                      className="text-xs text-stone-500 hover:text-red-600"
                      onClick={() => {
                        const next = { ...readSaved() };
                        delete next[n];
                        localStorage.setItem(SAVED_KEY, JSON.stringify(next));
                        setSaved(next);
                      }}
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex gap-1">
                <button className={button(false)} onClick={() => v && setJson(JSON.stringify(v.save(), null, 1))}>
                  Ver JSON
                </button>
                <button
                  className={button(false)}
                  onClick={() => {
                    try {
                      v?.load(JSON.parse(json));
                    } catch {
                      /* the box shows what is wrong */
                    }
                  }}
                >
                  Cargar JSON
                </button>
              </div>
              <textarea value={json} onChange={(e) => setJson(e.target.value)} rows={6} className="mt-1 w-full rounded border border-stone-300 bg-white p-1 font-mono text-[10px]" spellCheck={false} />
            </section>
          </>
        )}
      </aside>
    </div>
  );
}
