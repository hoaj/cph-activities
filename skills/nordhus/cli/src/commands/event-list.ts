import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import listEvents from "../operations/listEvents";
import getEvent from "../operations/getEvent";
import { dayOf, fold, isRealDate, listedOf, toRow, type Listed, type Row } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
/** The most pages of the list one run reads (nine events each; the house lists about forty). */
const MAX_PAGES = 10;

const row = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  categories: z.array(z.string()),
  date: z.string().min(1),
  time: z.string().nullable(),
  endTime: z.string().nullable(),
  venue: z.string().min(1),
  address: z.string().nullable(),
  area: z.string().min(1),
  priceDKK: z.number().nullable(),
  free: z.boolean().nullable(),
  priceText: z.string().nullable(),
  soldOut: z.literal(true).nullable(),
  cancelled: z.boolean(),
  url: z.string().min(1),
  ticketUrl: z.string().nullable(),
  description: z.string().nullable(),
});

export default defineCommand({
  name: "event list",
  summary:
    "Events at Nordhus, the culture house with a bar and long-table dinners at Århusgade 124A in Nordhavn, on a day or period, soonest first: jazz and other concerts, talks, folk dance, creative workshops, walks and dinners with a theme, with start, price, the evening's programme, the text and the ticket link",
  args: z.object({
    from: isoDate.optional().describe("first date an event is on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date an event is on, YYYY-MM-DD (default: the same as --from)"),
    query: z.string().optional().describe("words that must all be in the title, the category or the text (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also events the house marks as cancelled or postponed"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return (default 40)"),
  }),
  uses: [listEvents, getEvent],
  output: z.object({ events: z.array(row), total: z.number(), complete: z.boolean(), unreadable: z.number() }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");

    // The list, soonest first, a page at a time, until a page ends after the period or the list ends.
    const listed: { entry: Listed; at: NonNullable<Exclude<ReturnType<typeof listedOf>, "unreadable">> }[] = [];
    let unreadable = 0;
    let stopped = false;
    for (let paged = 1, read = 0; ; read++) {
      if (read === MAX_PAGES) {
        stopped = true;
        break;
      }
      const page = await call(listEvents, { action: "get_events_html", paged: String(paged) });
      const days: string[] = [];
      for (const entry of page.events) {
        const at = listedOf(entry);
        if (at === null) continue; // a standing offer with no date (the long-table dinner on weekdays)
        if (at === "unreadable") {
          // an event dated outside the period says nothing about it
          const day = dayOf(entry.tags);
          if (day === "unreadable" || day === null || (day >= from && day <= to)) unreadable++;
          continue;
        }
        days.push(at.date);
        listed.push({ entry, at });
      }
      const next = Number(page.next);
      if (next === 0) break;
      const inOrder = days.every((d, i) => i === 0 || days[i - 1]! <= d);
      if (inOrder && days.length > 0 && days[days.length - 1]! > to) break;
      if (next <= paged) {
        stopped = true; // a next page that is no later one: read no further
        break;
      }
      paged = next;
    }

    const seen = new Set<string>();
    const due = listed
      .filter(({ at }) => at.date >= from && at.date <= to && (args.includeCancelled || !at.cancelled))
      .filter(({ at }) => !seen.has(at.slug) && !!seen.add(at.slug))
      .sort((a, b) => `${a.at.date} ${a.at.time ?? "99:99"}`.localeCompare(`${b.at.date} ${b.at.time ?? "99:99"}`));

    // Each event's own page, read only for the events the answer shows.
    const words = fold(args.query ?? "").split(/\s+/).filter(Boolean);
    const rows: Row[] = [];
    let notRead = 0;
    for (const { entry, at } of due) {
      if (rows.length === args.limit) {
        notRead++;
        continue;
      }
      const r = toRow(at, entry, await call(getEvent, { id: at.slug }));
      if (!r) continue; // only for the house's members, or one evening of a course sold as a whole
      if (!words.every((w) => fold(`${r.title} ${r.categories.join(" ")} ${r.description ?? ""}`).includes(w))) continue;
      rows.push(r);
    }
    return {
      source: "Nordhus (nordhus.dk)",
      total: rows.length + notRead,
      // The list is of upcoming events, and may drop tonight's once it has begun.
      complete: from > now && unreadable === 0 && !stopped && notRead === 0,
      unreadable,
      events: rows,
    };
  },
});
