/**
 * An event at Kappa Bar CPH, the gaming bar in Rådhusstræde, from its own events page: mostly the weekly themed quiz, now and then a tournament. The page states no price.
 * Collected: their quizzes and parties.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Kappa Bar",
  venue: "Kappa Bar CPH",
  row: (e) => ({ categories: /quiz/i.test(e.title) ? ["Quiz"] : /turnering|tournament/i.test(`${e.title} ${e.description ?? ""}`) ? ["Gaming"] : [] }),
};
export default source;
