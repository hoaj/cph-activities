/**
 * An event at Børnenes Dyremark, the children's farm in Karens Minde park, from its own calendar: one row per day of an event that runs for several days (the Christmas tree sale), mostly outdoors. The CLI already leaves out the waitlist sign-up evenings.
 * Collected: the open days of Børnenes Dyremark, the children's farm in Karens Minde park, one row per day of an event that runs for several days, such as its Christmas tree sale; its waitlist sign-up evenings are left out.
 */
import { describe, parsePrice } from "../normalise";
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Børnenes Dyremark",
  venue: "Børnenes Dyremark",
  row: (e) => {
    const p = parsePrice(e.price);
    return {
      priceText: e.price ?? null, priceMin: p.min, priceMax: p.max, indoor: false, extra: { ...describe(e.description), ...(e.cancelled ? { cancelled: true } : {}) },
    };
  },
};
export default source;
