import Match from "./Match";
import { roscoWords } from "@/data/rosco-words";

// Words are picked on the client when a game starts (one set per team).
export default function Page() {
  return (
    <div className="flex flex-col items-center w-full">
      <Match definitions={roscoWords} />
    </div>
  );
}
