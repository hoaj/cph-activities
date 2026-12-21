/**
 * An event at Taphouse, the beer bar with 61 taps on Lavendelstræde by the City Hall Square, from its own events page (its Facebook events): the monthly pub quiz, the monthly blind beer tasting, now and then a release or a tap takeover.
 * Collected: Taphouse's quiz and beer tastings.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Taphouse",
  venue: "Taphouse",
  row: (e) => ({
    categories: /quiz/i.test(e.title) ? ["Quiz"] : /smagning|tasting/i.test(e.title) ? ["Ølsmagning"] : /takeover/i.test(e.title) ? ["Tap takeover"] : [],
    url: e.ticketUrl ?? e.url ?? null,
  }),
};
export default source;
