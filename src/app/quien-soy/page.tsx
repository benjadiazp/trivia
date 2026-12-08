import Match from "./Match";
import { characters } from "@/data/characters";

// Characters are picked on the client when a game starts.
export default function Page() {
  return (
    <div className="flex flex-col items-center w-full">
      <Match characters={characters} />
    </div>
  );
}
