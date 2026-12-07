import Match from "./Match";
import { questions } from "@/data/questions";
import { newQuestions } from "@/data/questions-new";

// Questions are picked on the client when a game starts (category and mode
// are chosen there), so the page itself can be static.
const allQuestions = [...questions, ...newQuestions];

export default function Game() {
  return <Match questions={allQuestions} />;
}
