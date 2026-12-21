import { base, hhmm } from "../normalise";
import type { Item } from "../types";
import type { Raw, SourceDef } from "./source";

function items(raw: Raw, date: string, group: string): Item[] {
  return (raw?.events ?? []).map((e: Raw) =>
    base({
      id: `brugbyen:${e.id}`, source: "brugbyen", title: e.title, date: e.date ?? date, time: hhmm(e.time), endTime: hhmm(e.endTime),
      venue: e.venue ?? null, area: e.area ?? "cph", audience: [group], url: e.url ?? null,
      extra: {
        timeMayDiffer: !!e.timeMayDiffer, recurring: !!e.recurring, group, ...(e.shownDate ? { shownDate: e.shownDate } : {}),
        ...(e.ribbon === "Aflyst" ? { cancelled: true } : {}), ...(e.ribbon === "Udsolgt" ? { onSale: false } : {}),
      },
    }),
  );
}

const source: SourceDef = {
  name: "Brug Byen",
  perDate: true,
  items,
};
export default source;
