/**
 * Live music or a pub quiz at Jernbanecaféen, the pub by Copenhagen Central Station, from its own calendar.
 * Collected: live music and pub quizzes at Jernbanecaféen.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Jernbanecaféen",
  venue: "Jernbanecaféen",
  row: (e) => ({ categories: /(?<!\p{L})(?:live mus|koncert)/iu.test(e.title) ? ["Koncert"] : /quiz/i.test(e.title) ? ["Quiz"] : [] }),
};
export default source;
