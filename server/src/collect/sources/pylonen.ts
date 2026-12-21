/**
 * An event at Pylonen, the cultural free zone under Langebro, from its own events page: parties, concerts, markets, talks; the analysis tells which.
 * Collected: parties, concerts, markets and get-togethers at Pylonen, the cultural free zone under Langebro.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Pylonen",
  venue: "Pylonen",
  row: (e) => ({ priceText: e.price ?? null, indoor: null }),
};
export default source;
