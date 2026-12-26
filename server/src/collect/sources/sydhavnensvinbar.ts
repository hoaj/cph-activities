/**
 * An event of Sydhavnens Vinbar, at the wine bar or its Minibaren or Cellar4: a wine quiz, a seating of a tasting, the knitting club. A price is per person.
 * Collected: wine quizzes, champagne and wine tastings with fixed seatings and the knitting club of Sydhavnens Vinbar, its Minibaren and Cellar4, from its shop's events collection; the gift cards sold there are left out.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Sydhavnens Vinbar",
  // its shop (Shopify) answers the server's own address 429 with Retry-After: 60
  retryDelays: [60_000],
  throughProxy: true,
  venue: "Sydhavnens Vinbar",
  row: (e) => ({
    free: typeof e.priceDKK === "number" ? e.priceDKK === 0 : null, categories: /quiz/i.test(e.title) ? ["Quiz"] : /smagning/i.test(e.title) ? ["Wine tasting"] : [],
    url: e.ticketUrl ?? e.url ?? null, priceMax: null,
  }),
};
export default source;
