/** Club nights. */
import { describe } from "../normalise";
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Hangaren",
  row: (e) => ({
    ...(e.free === true && { priceMin: 0, priceMax: 0 }), categories: ["Natklub"], indoor: null,
    extra: { ...describe((e.artists ?? []).join(", ")), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
  }),
};
export default source;
