// Keep the clock and global audio subscriptions here. A moving sun should
// only update the toolbar, leaving the timeline and story cards alone.
import { Suspense, lazy, useEffect, useState } from "react";
import {
  ArrowsPointingInIcon,
  ArrowsPointingOutIcon,
  BookOpenIcon,
  Cog6ToothIcon,
  FilmIcon,
  GlobeEuropeAfricaIcon,
  InformationCircleIcon,
  MapIcon,
  MapPinIcon,
  MinusIcon,
  MoonIcon,
  MusicalNoteIcon,
  PlusIcon,
  QuestionMarkCircleIcon,
  SparklesIcon,
  SpeakerWaveIcon,
  SpeakerXMarkIcon,
  Square3Stack3DIcon,
  SunIcon,
  UsersIcon,
  VideoCameraIcon,
} from "@heroicons/react/24/solid";
import { setMusicEnabled, setSfxEnabled, useMusicEnabled, useSfxEnabled } from "../../sfx";
import { ActionRow, ToggleRow, WalkIcon } from "./mapUi";
import GraphicsPanel from "./GraphicsPanel";
import MapToolbar, { type Tool } from "./MapToolbar";
import type { SceneHost, useMapViewport } from "./useMapScene";
import type { MapLayers } from "./useMapLayers";
import type { useMapPlayback } from "./useMapPlayback";

// The weather controls load with weather.ts, which needs three.js: kept off the page's first load.
const ConnectedWeatherControls = lazy(() => import("./WeatherControls").then((m) => ({ default: m.ConnectedWeatherControls })));

type Props = {
  host: Pick<SceneHost, "ready" | "sceneRef" | "walking" | "filming">;
  viewport: Pick<ReturnType<typeof useMapViewport>, "fullscreen" | "toggleFullscreen">;
  layers: MapLayers;
  speech: ReturnType<typeof useMapPlayback>;
  visible: boolean;
  open: string | null;
  setOpen: (id: string | null) => void;
};

export default function MapTools({ host, viewport, layers, speech, visible, open, setOpen }: Props) {
  const { ready, sceneRef, walking, filming } = host;
  const { fullscreen, toggleFullscreen } = viewport;
  const {
    cine, setCine, territories, setTerritories, helper, setHelper,
    showPlaces, setShowPlaces, showPeople, setShowPeople, showRoutes, setShowRoutes,
    lifeOn, setLife,
  } = layers;
  // The stories' music (score.ts) follows the games' music setting.
  const musicOn = useMusicEnabled();
  // The sounds of the land (ambience.ts) follow the games' sound effects setting.
  const sfxOn = useSfxEnabled();
  // The hour of the day on the map (sky, light, night), and whether it moves on.
  const [hour, setHour] = useState(15);
  const [timeFlows, setTimeFlows] = useState(false);

  useEffect(() => {
    if (!ready) return;
    sceneRef.current?.onHour(setHour);
    sceneRef.current?.setTime(hour, timeFlows);
  }, [sceneRef, ready, hour, timeFlows]);

  // The time settings survive a story hiding the controls.
  if (!visible) return null;
  const tools: Tool[] = [
    {
      id: "camara",
      label: "Cámara",
      icon: <VideoCameraIcon className="w-5 h-5" />,
      active: cine || walking || fullscreen,
      content: () => (
        <div className="flex flex-col gap-0.5">
          <div className="flex gap-2 mb-1">
            <button onClick={() => sceneRef.current?.zoomBy(0.6)} className="flex-1 min-h-11 flex items-center justify-center gap-1.5 rounded-xl bg-violet-50 font-bold text-violet-700 hover:bg-violet-100" title="Acercar (+)">
              <PlusIcon className="w-5 h-5" /> Acercar
            </button>
            <button onClick={() => sceneRef.current?.zoomBy(1.6)} className="flex-1 min-h-11 flex items-center justify-center gap-1.5 rounded-xl bg-violet-50 font-bold text-violet-700 hover:bg-violet-100" title="Alejar (−)">
              <MinusIcon className="w-5 h-5" /> Alejar
            </button>
          </div>
          <ActionRow label="Ver todo el mapa" shortcut="0" icon={<GlobeEuropeAfricaIcon />} onClick={() => sceneRef.current?.reset()} />
          <ActionRow label={fullscreen ? "Salir de pantalla completa" : "Pantalla completa"} shortcut="F" icon={fullscreen ? <ArrowsPointingInIcon /> : <ArrowsPointingOutIcon />} onClick={toggleFullscreen} active={fullscreen} />
          <ActionRow label="Modo cine: las historias con tomas de película" shortcut="C" icon={<FilmIcon />} onClick={() => setCine((on) => !on)} active={cine} />
          <ActionRow
            label={walking ? "Volver al mapa" : "Caminar por la ciudad"}
            icon={<WalkIcon />}
            onClick={() => {
              setOpen(null);
              sceneRef.current?.walk(!walking);
            }}
            active={walking}
          />
          {filming && !cine && <ActionRow label="Tomar la cámara" shortcut="Esc" icon={<VideoCameraIcon />} onClick={() => sceneRef.current?.releaseCamera()} />}
          <p className="text-xs mt-1">Clic derecho o mantén el dedo sobre el mapa para caminar en ese lugar.</p>
        </div>
      ),
    },
    {
      id: "capas",
      label: "Capas",
      icon: <Square3Stack3DIcon className="w-5 h-5" />,
      active: territories || helper,
      content: () => (
        <div className="flex flex-col gap-0.5">
          <ToggleRow label="Territorios" hint="Tribus, reinos, imperios y provincias de la época; tócalos para saber más" shortcut="T" icon={<MapIcon />} on={territories} onChange={setTerritories} />
          <ToggleRow label="Lugares" hint="Los nombres de las ciudades y los sitios" icon={<MapPinIcon />} on={showPlaces} onChange={setShowPlaces} />
          <ToggleRow label="Personas" hint="La gente y los animales de las ciudades, los caminos y los campos" icon={<UsersIcon />} on={showPeople} onChange={setShowPeople} />
          <ToggleRow label="Rutas de los viajes" hint="Las líneas de las historias hasta este año" icon={<BookOpenIcon />} on={showRoutes} onChange={setShowRoutes} />
          <ToggleRow label="¿Qué es esto?" hint="Nombra lo que se ve: edificios, personas, animales y cosas" shortcut="Q" icon={<QuestionMarkCircleIcon />} on={helper} onChange={setHelper} />
          <ToggleRow label="Animación" hint="El agua, las nubes, las plantas y las aves" icon={<SparklesIcon />} on={lifeOn} onChange={setLife} />
        </div>
      ),
    },
    {
      id: "hora",
      label: "Hora y clima",
      icon: hour >= 6 && hour < 18.5 ? <SunIcon className="w-5 h-5" /> : <MoonIcon className="w-5 h-5" />,
      active: timeFlows,
      content: () => (
        <div className="flex flex-col gap-3">
          <p className="font-semibold text-ink flex items-baseline justify-between">
            Hora del día
            <span className="font-display font-bold text-violet-700 tabular-nums">
              {String(Math.floor(hour)).padStart(2, "0")}:{String(Math.floor((hour % 1) * 60)).padStart(2, "0")}
            </span>
          </p>
          <input type="range" min={0} max={24} step={0.25} value={hour} onChange={(e) => setHour(Number(e.target.value))} className="w-full h-8 accent-violet-600" aria-label="Hora del día" />
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["Amanecer", 6.3],
                ["Mediodía", 12],
                ["Tarde", 15],
                ["Atardecer", 17.7],
                ["Noche", 22],
              ] as const
            ).map(([label, h]) => (
              <button key={label} onClick={() => setHour(h)} className="min-h-9 px-3 rounded-full bg-violet-50 font-bold text-violet-700 hover:bg-violet-100">
                {label}
              </button>
            ))}
          </div>
          <ToggleRow label="El tiempo pasa" hint="Un día en unos 3 minutos" on={timeFlows} onChange={setTimeFlows} />
          {/* The month and the weather (roadmap row 50). */}
          <Suspense fallback={null}>
            <ConnectedWeatherControls />
          </Suspense>
        </div>
      ),
    },
    {
      id: "sonido",
      label: "Sonido",
      icon: speech.enabled || musicOn || sfxOn ? <SpeakerWaveIcon className="w-5 h-5" /> : <SpeakerXMarkIcon className="w-5 h-5" />,
      content: () => (
        <div className="flex flex-col gap-0.5">
          <ToggleRow label="Narrador" hint="Lee cada paso de las historias" icon={<SpeakerWaveIcon />} on={speech.enabled} onChange={speech.setEnabled} />
          <ToggleRow label="Música" hint="La música de las historias" icon={<MusicalNoteIcon />} on={musicOn} onChange={setMusicEnabled} />
          <ToggleRow label="Sonidos del lugar" hint="El mar, el viento, las aves, la ciudad (los mismos que los efectos de los juegos)" icon={<SparklesIcon />} on={sfxOn} onChange={setSfxEnabled} />
        </div>
      ),
    },
    {
      id: "ajustes",
      label: "Ajustes",
      icon: <Cog6ToothIcon className="w-5 h-5" />,
      content: () => (
        <div className="flex flex-col gap-4">
          <GraphicsPanel getScene={() => sceneRef.current} />
          <section className="flex flex-col gap-1.5 pt-3 border-t border-violet-100" aria-label="Fuentes del mapa">
            <p className="font-display font-bold text-ink flex items-center gap-1.5">
              <InformationCircleIcon className="w-5 h-5 text-violet-600" /> Sobre este mapa
            </p>
            <p>Relieve: Terrain Tiles (AWS Open Data: SRTM, GMTED2010, ETOPO1). Colores: NASA Blue Marble.</p>
            <p>La altura se exagera de lejos para que se vean los montes; de cerca es casi la real.</p>
            <p>Los ríos, los caminos y las fechas de las ciudades son aproximados.</p>
          </section>
        </div>
      ),
    },
  ];

  return <MapToolbar tools={tools} open={open} setOpen={setOpen} />;
}
