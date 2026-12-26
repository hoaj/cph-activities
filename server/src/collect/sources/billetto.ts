import { base, describe, hhmm, num, parsePrice } from "../normalise";
import type { Item } from "../types";
import type { Raw, SourceDef } from "./source";

/** A night may end the next morning; an end a day or more away is not the showing's. */
const endsSoon = (start: unknown, end: unknown): boolean => {
  const ms = Date.parse(`${String(end).slice(0, 16)}Z`) - Date.parse(`${String(start).slice(0, 16)}Z`);
  return ms > 0 && ms < 24 * 3600_000;
};

function items(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => !e.ongoing)
    .map((e: Raw) => {
      const startDate = (e.startsAt ?? date).slice(0, 10);
      return base({
        id: `billetto:${e.id}`, source: "billetto", title: e.title, date: startDate, time: hhmm(e.startsAt?.slice(11)),
        endTime: endsSoon(e.startsAt, e.endsAt) ? hhmm(e.endsAt.slice(11)) : null,
        venue: e.venue ?? null, address: e.address ?? null, postcode: e.postcode ?? null, priceText: e.priceRange ?? null, priceMin: e.free ? 0 : num(e.price),
        priceMax: e.free ? 0 : (parsePrice(e.priceRange).max ?? num(e.price)), free: e.free ?? null,
        categories: [e.category, e.subcategory].filter(Boolean), url: e.url ?? null, times: e.times ?? undefined,
        ...(e.point ? { point: e.point } : {}),
        extra: { ...describe(e.text || e.description), onSale: e.soldOut == null ? e.onSale : !e.soldOut, slots: e.slots, ...(e.timeMayDiffer ? { timeMayDiffer: true } : {}) },
      });
    });
}

const source: SourceDef = {
  name: "Billetto",
  command: (date) => ["event", "search", "--from", date, "--to", date, "--limit", "300", "--full-text"],
  perDate: true,
  items,
};
export default source;
