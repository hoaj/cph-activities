/**
 * An event at The Globe, the Irish pub in Nørregade, from its own events page: a pub quiz, live music, a party. The CLI already leaves out the matches on its screens.
 * Collected: their quizzes and parties.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "The Globe",
  venue: "The Globe Irish Pub",
  row: (e) => ({ categories: /quiz/i.test(e.title) ? ["Quiz"] : e.category === "Live Music" ? ["Koncert"] : [] }),
};
export default source;
