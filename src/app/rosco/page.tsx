import Match from "./Match";
import { Word } from "@/types";
import { definitions as definitionsData } from "@/data/definitions";
import { cookies } from "next/headers";

export const dynamic = "force-dynamic";

const getWords = () => {
  const words: Word[] = [];
  Object.keys(definitionsData).forEach((letter: string) => {
    const randomIndex = Math.floor(
      Math.random() * definitionsData[letter].length
    );
    const randomDefinition = definitionsData[letter][randomIndex];
    words.push({
      letter,
      word: randomDefinition.word,
      definition: randomDefinition.definition,
      state: "unanswered",
    });
  });
  return words;
};

export default async function Page() {
  const words = getWords();
  cookies().get("words");
  return (
    <div className="flex flex-col items-center w-full">
      <Match wordsData={words} />
    </div>
  );
}
