/**
 * A stand-up comedy show at Knock Knock Comedy Club on Strøget, from the programme on its own front page: open mics, Mandags Grin, Knock Knock Night, Late Night Comedy, some in English. The price has Wix's service fee in it; two prices are in the text only.
 * Collected: the stand-up shows of Knock Knock Comedy Club on Strøget, from its front page's Wix events.
 */
import { num, parsePrice } from "../normalise";
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Knock Knock Comedy Club",
  venue: "Knock Knock Comedy Club",
  row: (e) => {
    const p = parsePrice(e.priceText);
    return { priceMin: num(e.priceDKK) ?? p.min, priceMax: num(e.priceDKK) ?? p.max, categories: ["Comedy"] };
  },
};
export default source;
