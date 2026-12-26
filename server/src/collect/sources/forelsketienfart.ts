/**
 * A singles event of Forelsket i en fart (speed dating by age group, a mingle evening, a party), from its shop. Its place is only on its page, which the shop refuses to plain fetch: no venue. A price is per ticket.
 * Collected: speed dating by age group, mingle evenings and parties for singles of Forelsket i en fart, from its shop's Copenhagen events collection; no place: it is only on each event's page, which the shop refuses to plain fetch.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Forelsket i en fart",
  // its shop (Shopify) answers the server's own address 429 with Retry-After: 60
  retryDelays: [60_000],
  throughProxy: true,
  row: (e) => ({
    free: typeof e.priceDKK === "number" ? e.priceDKK === 0 : null, audience: ["voksne"], categories: ["Dating"], url: e.ticketUrl ?? e.url ?? null, priceMax: null,
  }),
};
export default source;
