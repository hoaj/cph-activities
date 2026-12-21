/**
 * A concert at VEGA: one row per hall and start; a moved concert is cancelled on its old date.
 * Collected: concerts.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "VEGA",
  row: (e) => ({
    priceText: e.priceDKK != null ? `${e.priceDKK} kr.` : null, free: e.priceDKK === 0 ? true : null,
    audience: /(?<!\p{L})(?:for børn|børnekoncert)(?!\p{L})/iu.test(e.title) ? ["børn"] : [], categories: ["Koncert", ...(e.genres ?? [])],
  }),
};
export default source;
