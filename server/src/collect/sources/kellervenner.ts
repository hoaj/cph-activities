/**
 * An event at Kellervenner, the cellar bar on Amagerbro, from its own calendar: live music, comedy, DJ nights, bingo, jam nights, as the bar's own categories say.
 * Collected: the cellar bar's own calendar.
 */
import { num, parsePrice } from "../normalise";
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Kellervenner",
  venue: "Kellervenner",
  row: (e) => {
    const p = parsePrice(e.priceText);
    return { priceMin: num(e.priceDKK) ?? p.min, priceMax: num(e.priceDKK) ?? p.max, categories: e.categories ?? [] };
  },
};
export default source;
