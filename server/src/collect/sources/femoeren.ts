/**
 * A concert of Musikforeningen 5-øren, from its own calendar: indoors, in a hall it rents; the price as the site writes it ("Ståpladser 285,- DKK i forsalg").
 * Collected: the concerts of Musikforeningen 5-øren, the music association on Amager; those in its halls outside Copenhagen, Skottegårdsskolen in Kastrup among them, are marked outside.
 */
import { parsePrice } from "../normalise";
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "5-øren",
  crawlDelayMs: 3_000,
  row: (e) => {
    const p = parsePrice(e.price);
    return { priceText: e.price ?? null, priceMin: p.min, priceMax: p.max, categories: ["Koncert"] };
  },
};
export default source;
