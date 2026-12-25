import ReactDOM from "react-dom";
import terrain from "../../../../public/terrain/terrain.json";
import BibleMap from "./BibleMap";
import { firstViewFiles } from "./preload";
import StartLimit from "./StartLimit";

export default function Page() {
  // The files of the map's first view, asked for in the page's head: they
  // download while the scripts load and hydrate, instead of after the scene's
  // chunk has asked for terrain.json and read it (preload.ts).
  for (const href of firstViewFiles(terrain)) ReactDOM.preload(href, { as: "fetch", crossOrigin: "anonymous" });
  return (
    <>
      <BibleMap />
      <StartLimit />
    </>
  );
}
