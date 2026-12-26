/**
 * An event from MigogKBH's calendar. One the calendar places only in a district ("København S", "Indre By") has no house to put on the map and is left out; the other sources list most such events with their place.
 * Collected: MigogKBH's events calendar; an event it places only in a district is left out, since the map could not place it.
 */
import { base, describe, hhmm, num } from "../normalise";
import type { Item } from "../types";
import type { Raw, SourceDef } from "./source";

function items(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date && typeof e.venue === "string" && e.venue.trim() !== "")
    .map((e: Raw) => {
      const price = num(e.priceDKK);
      const categories: string[] = (e.categories ?? []).filter((c: unknown) => typeof c === "string" && c);
      return base({
        id: `migogkbh:${e.id}`, source: "migogkbh", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue,
        address: null, area: e.area ?? "kbh",
        // the site's price is its cheapest ticket ("Billet - Fra")
        priceText: price === null ? null : price === 0 ? "Gratis" : `Fra ${price} kr.`, priceMin: price, priceMax: price === 0 ? 0 : null,
        free: e.free === true ? true : null, audience: categories.some((c) => /^børn$/i.test(c)) ? ["børn"] : [], categories, url: e.url ?? null,
        extra: { ...describe(e.description), ...(e.cancelled ? { cancelled: true } : {}) },
      });
    });
}

const source: SourceDef = {
  name: "MigogKBH",
  items,
};
export default source;
