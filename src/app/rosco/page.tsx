import Match from "./Match";
import { definitions } from "@/data/definitions";

// Words are picked on the client when a game starts (one set per team).
export default function Page() {
  return (
    <div className="flex flex-col items-center w-full">
      <Match definitions={definitions} />
    </div>
  );
}
