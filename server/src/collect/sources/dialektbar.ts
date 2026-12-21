/**
 * An event at dialekt Beer Bar on Vesterbro, from its own events page: the Dialekt Quiz League, a music bingo, Mød bryggeren (a brewery takes over the taps). A price only when the event's text gives one; the quiz is free to take part in.
 * Collected: the quiz league and bar events of Dialekt Beer Bar.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Dialekt Beer Bar",
  venue: "Dialekt Beer Bar",
  row: (e) => ({
    categories: /quiz/i.test(e.title) ? ["Quiz"] : /bingo/i.test(e.title) ? ["Bingo"] : /mød bryggeren|tap takeover/i.test(e.title) ? ["Tap takeover"] : [],
  }),
};
export default source;
