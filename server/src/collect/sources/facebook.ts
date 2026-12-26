/**
 * Facebook pages' own events: no price, kind or text in the list, so those stay unknown.
 * Collected: the upcoming events of the Facebook pages in the city's `facebook-pages.json` (server/cities), chosen by hand; read from Chrome, so the collector hands it no fetch.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Facebook",
  fromChrome: true,
  row: (e) => ({ priceText: null, priceMin: null, priceMax: null, free: null, indoor: null, extra: { ...(e.cancelled ? { cancelled: true } : {}) } }),
};
export default source;
