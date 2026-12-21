import { base, describe, hhmm } from "../normalise";
import type { Item } from "../types";
import type { Raw, SourceDef } from "./source";

function items(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => !e.ongoing)
    .map((e: Raw) => {
      const genres = String(e.genre ?? "").split(",").map((s) => s.trim()).filter(Boolean);
      const times = (e.times ?? []) as { time: string; endTime: string | null }[];
      return base({
        id: `kultunaut:${e.id}`, source: "kultunaut", title: e.title, date: e.date ?? date, time: hhmm(e.time), endTime: hhmm(times.length > 1 ? times.at(-1)!.endTime : e.endTime),
        ...(times.length > 1 && { times: times.map((t) => t.time), endTimes: times.map((t) => t.endTime) }),
        venue: e.venue ?? null, area: e.area ?? "cph", categories: genres, audience: genres.some((g) => /børn/i.test(g)) ? ["børn"] : [],
        indoor: genres.some((g) => /biograf|film|teater|udstilling|foredrag/i.test(g)) ? true : null,
        url: e.url ?? null, extra: describe(e.description),
      });
    });
}

const source: SourceDef = {
  name: "KultuNaut",
  command: (date) => ["event", "list", "--from", date, "--all"],
  perDate: true,
  items,
};
export default source;
