/**
 * A showing at Citizen, the cocktail bar on Valkendorfsgade, from its upcoming-events page: mostly stand-up comedy nights in Danish and English, now and then a live podcast or a party.
 * Collected: stand-up comedy nights, live podcasts and parties at Citizen, the cocktail bar on Valkendorfsgade.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Citizen",
  venue: "Citizen",
  row: (e) => ({
    free: typeof e.priceDKK === "number" ? e.priceDKK === 0 : null, categories: /comedy|stand-?up/i.test(e.title) ? ["Comedy"] : /podcast/i.test(e.title) ? ["Podcast"] : [],
    extra: { onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) }, priceMax: null,
  }),
};
export default source;
