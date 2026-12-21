/** `stage` is the place you go to (`venue` is the institution). The top price is there only with --details. */
import { base, describe, hhmm, num, rowId } from "../normalise";
import type { Item } from "../types";
import type { Raw, SourceDef } from "./source";

function items(raw: Raw, date: string): Item[] {
  return (raw?.shows ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) => {
      const free = e.free === true;
      const min = free ? 0 : num(e.priceMinDKK);
      const max = free ? 0 : num(e.priceMaxDKK);
      const priceText = free || min == null ? null : max != null ? `${min}–${max} kr.` : `fra ${min} kr.`;
      const onSale = e.availability == null ? null : e.availability !== "soldOut" && e.availability !== "cancelled";
      const cancelled = e.availability === "cancelled" ? { cancelled: true } : {};
      return base({
        // a cancelled performance and one put up in its place are two rows
        id: rowId("kglteater", e.date, hhmm(e.time), e.title, e.stage) + (e.availability === "cancelled" ? ":cancelled" : ""), source: "kglteater", kind: "show", title: e.title,
        date: e.date, time: hhmm(e.time), venue: e.stage ?? e.venue ?? null, address: e.venue ?? null, area: e.area ?? "cph",
        priceText, priceMin: min, priceMax: max, free, ageFrom: num(e.ageFrom), audience: e.forChildren ? ["børn"] : [],
        categories: [e.genre].filter(Boolean), indoor: true, url: e.bookingUrl ?? e.url ?? null,
        extra: { ...describe(e.description), premiere: !!e.premiere, onSale, ...cancelled },
      });
    });
}

const source: SourceDef = {
  name: "Det Kgl. Teater",
  command: (date) => ["show", "list", "--from", date, "--to", date, "--limit", "300", "--include-cancelled"],
  items,
};
export default source;
