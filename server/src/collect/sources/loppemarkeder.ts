/**
 * A market day from Loppemarkeder.dk: one row per day it is held; a Christmas market by the site's category, else a flea market.
 * Collected: flea and Christmas markets.
 */
import { describe } from "../normalise";
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Loppemarkeder.dk",
  row: (e) => ({
    // the site's place is often the address itself: "Blegdamsvej 132, 2100 Kbh Ø"
    venue: e.venue?.split(",")[0]?.trim() || null, address: e.address ?? e.venue ?? null,
    priceText: e.price ?? null, categories: [(e.categories ?? []).includes("Julemarked") ? "Julemarked" : "Loppemarked"],
    extra: { ...describe(e.description), home: e.website ?? null, ...(e.cancelled ? { cancelled: true } : {}) }, indoor: null,
  }),
};
export default source;
