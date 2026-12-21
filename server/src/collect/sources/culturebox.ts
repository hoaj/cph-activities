/** Club nights. */
import { describe, num } from "../normalise";
import type { Raw, SourceDef } from "./source";

const source: SourceDef = {
  name: "Culture Box",
  command: (date) => ["event", "list", "--from", date, "--to", date, "--limit", "60"],
  row: (e, raw) => ({
    priceText: e.price ?? null, ...(e.free === true && { priceMin: 0, priceMax: 0 }), ageFrom: num(e.ageFrom) ?? num(raw.houseAgeFrom), categories: ["Natklub"],
    extra: { ...describe((e.rooms ?? []).flatMap((r: Raw) => r.artists ?? []).join(", ")), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
  }),
};
export default source;
