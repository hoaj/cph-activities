/**
 * An event from Rört's "What's on" page (sauna, café and studio, Thoravej 35). A "Retreat & Festival" is held away from Rört (in Sweden) though the page gives Rört's address, so it is left out. A course of several days is one item on its first day, without an end time that belongs to another day.
 * Collected: Rört's community evenings, sauna rituals, workshops and family classes; its retreats abroad are left out.
 */
import { base, describe, hhmm, num } from "../normalise";
import type { Item } from "../types";
import type { Raw, SourceDef } from "./source";

function items(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date && !/retreat/i.test(e.category ?? ""))
    .map((e: Raw) =>
      base({
        id: `rort:${e.id}`, source: "rort", title: e.title, date: e.date, time: hhmm(e.time), endTime: e.endDate === e.date ? hhmm(e.endTime) : null,
        venue: e.venue ?? null, address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null,
        priceMin: e.free === true ? 0 : num(e.priceDKK), priceMax: e.free === true ? 0 : num(e.priceDKK), free: e.free ?? null, audience: /^family$/i.test(e.category ?? "") ? ["børn", "familie"] : [],
        categories: [e.category].filter(Boolean), url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

const source: SourceDef = {
  name: "Rört",
  items,
};
export default source;
