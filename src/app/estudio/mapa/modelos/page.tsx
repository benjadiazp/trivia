import type { Metadata } from "next";
import ModelViewer from "./ModelViewer";

export const metadata: Metadata = { title: "Modelos del mapa" };

// A workbench for the map's models, animations and scenes (development).
export default function Page() {
  return <ModelViewer />;
}
