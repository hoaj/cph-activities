/**
 * An event at Kammerateriet or Bogholderiet, two bars with one calendar on Frederiksø in Svendborg's harbour, or a festival in the municipality that the calendar announces, on its first day. Free only when the text says that taking part is; another price is only in the text.
 * Collected: the bars' quiz shows, music bingo, brunch parties, dinners, concerts and beer tastings, from their calendar page.
 */
import type { SourceDef } from "./source";

/** Words in a title and the category they give. */
const CATEGORIES: [RegExp, string][] = [
  [/quiz/i, "Quiz"],
  [/banko|bingo/i, "Bingo"],
  [/brunch/i, "Brunch"],
  [/bearnaiseklubben/i, "Middag"],
  [/ølsmagning/i, "Ølsmagning"],
  [/tap takeover/i, "Tap takeover"],
  [/(?<!\p{L})live(?!\p{L})|koncert/iu, "Koncert"],
  [/festival|havnefest/i, "Festival"],
];

const source: SourceDef = {
  name: "Kammerateriet",
  row: (e) => ({ categories: CATEGORIES.filter(([re]) => re.test(e.title)).map(([, c]) => c), indoor: /festival|havnefest/i.test(e.title) ? null : true }),
};
export default source;
