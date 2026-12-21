import { base, describe, hhmm, rowId, parsePrice } from "../normalise";
import type { Item } from "../types";
import type { Raw, SourceDef } from "./source";

/**
 * Whether Understory says an Absalon occurrence is sold out: the times of its experiences on its date, at its start
 * (or the date's only one, when none starts then and it is its post's only occurrence that date), all without a seat
 * left. Unknown (null) without such a time.
 */
export function absalonSoldOut(e: Raw, slots: Raw[] | undefined, alone = true): boolean | null {
  const ids: string[] = e.experienceIds ?? [];
  const day = (slots ?? []).filter((s: Raw) => ids.includes(s.experienceId) && s.date === e.date);
  const atStart = day.filter((s: Raw) => s.time === hhmm(e.time));
  const hit = atStart.length ? atStart : alone && day.length === 1 ? day : [];
  return hit.length ? hit.every((s: Raw) => s.soldOut === true) : null;
}

function items(raw: Raw, date: string, slots?: Raw[]): Item[] {
  const events: Raw[] = (raw?.events ?? []).filter((e: Raw) => e.date === date);
  // a post's occurrences that date share its experiences
  const post = (e: Raw) => [...(e.experienceIds ?? [])].sort().join(",");
  const occurrences = new Map<string, number>();
  for (const e of events) occurrences.set(post(e), (occurrences.get(post(e)) ?? 0) + 1);
  return events
    .map((e: Raw) => {
      const cats: string[] = e.categories ?? [];
      const p = parsePrice(e.price);
      return base({
        id: rowId("absalon", e.date, hhmm(e.time), e.title), source: "absalon", title: e.title, date: e.date, time: hhmm(e.time),
        endTime: hhmm(e.endTime), venue: e.venue ?? null, address: e.address ?? null, priceText: e.price ?? null, free: e.free ?? null,
        priceMin: e.free ? 0 : p.min, priceMax: e.free ? 0 : p.max,
        audience: cats.some((c) => /børn/i.test(c)) ? ["børn", "familie"] : [], categories: cats,
        indoor: cats.some((c) => /ude-af-huset/i.test(c)) ? false : null, url: e.url ?? null,
        extra: { ...describe(e.description), ...(absalonSoldOut(e, slots, occurrences.get(post(e)) === 1) && { onSale: false }) },
      });
    });
}

const source: SourceDef = {
  name: "Absalon",
  items,
};
export default source;
