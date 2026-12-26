/**
 * An event at Svendborgsund Bryghus, a brewery on Nyborgvej in Svendborg with a bar and a small stage, the Tasting Room.
 * Collected: its after-work concerts, music bingo, comedy nights, live shows and yearly beer festival, from its events page.
 */
import type { SourceDef } from "./source";

/** Words in a title and the category they give. */
const CATEGORIES: [RegExp, string][] = [
  [/koncert|fredagsrock/i, "Koncert"],
  [/banko|bingo/i, "Bingo"],
  [/quiz/i, "Quiz"],
  [/comedy|stand-?up/i, "Comedy"],
  [/ølsmagning/i, "Ølsmagning"],
  [/festival/i, "Festival"],
];

const source: SourceDef = {
  name: "Svendborgsund Bryghus",
  row: (e) => ({ categories: CATEGORIES.filter(([re]) => re.test(e.title)).map(([, c]) => c) }),
};
export default source;
