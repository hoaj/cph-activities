/**
 * A session with Sauna Svala, the mobile sauna at Sluseholmen, from its booking pages on Understory: guided saunagus of several kinds and now and then a course for gus masters. "Fra 200 kr." is the cheapest ticket, so the highest price is not known.
 * Collected: Sauna Svala's gus.
 */
import { num } from "../normalise";
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Sauna Svala",
  venue: "Sauna Svala",
  row: (e) => ({
    priceMax: /^fra\b/i.test(e.priceText ?? "") ? null : num(e.priceDKK), categories: /kursus/i.test(e.title) ? ["Kursus"] : ["Saunagus"],
  }),
};
export default source;
