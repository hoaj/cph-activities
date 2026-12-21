/**
 * An event at Caféen?, the student-run café-bar at Universitetsparken 15C on Nørre Campus, open to all, from the Facebook events its own site mirrors: the Wednesday pub quiz, bingo, concerts, parties, Friday bars, game nights and the festival on the campus lawn. Facebook gives no price: free only when the text says free entry.
 * Collected: the student bar Caféen?
 */
import type { SourceDef } from "./source";

/** Words in a title at Caféen? and the category they give, in the café's own words. */
const CAFEEN_CATEGORIES: [RegExp, string][] = [
  [/quiz/i, "Quiz"],
  [/bingo/i, "Bingo"],
  [/livemusik|live music|koncert|concert/i, "Koncert"],
  [/festival/i, "Festival"],
  [/frebar|fredagsbar/i, "Fredagsbar"],
  [/board game|brætspil|meeple|game night|spilaften/i, "Brætspil"],
  [/fest(?!ival)|party/i, "Fest"],
];

const source: SourceDef = {
  name: "Caféen?",
  venue: "Caféen?",
  row: (e) => ({ categories: CAFEEN_CATEGORIES.filter(([re]) => re.test(e.title)).map(([, c]) => c), indoor: /festival/i.test(e.title) ? null : true }),
};
export default source;
