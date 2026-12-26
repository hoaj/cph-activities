import { z } from "zod";
import { citiesOf, CITY_HELP } from "../../../../cities";
import { defineCommand, inputFailure } from "../runtime/command";
import listPlaceEvents from "../operations/listPlaceEvents";
import listCalendarItems from "../operations/listCalendarItems";
import getEvent from "../operations/getEvent";
import { LISTS, MAX_PAGES, candidates, copenhagen, isRealDate, matches, membersOnly, withDetail, type Entry, type Row } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

const row = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  date: z.string().min(1),
  time: z.string().nullable(),
  endTime: z.string().nullable(),
  venue: z.string().min(1),
  address: z.string().nullable(),
  point: z.object({ lat: z.number(), lng: z.number() }).nullable(),
  area: z.string().min(1),
  priceDKK: z.number().nullable(),
  free: z.boolean().nullable(),
  priceText: z.string().nullable(),
  soldOut: z.literal(true).nullable(),
  cancelled: z.boolean(),
  categories: z.array(z.string()),
  url: z.string().min(1),
  ticketUrl: z.string().nullable(),
  description: z.string().nullable(),
});

type Page = { entries: Entry[]; has_more: boolean; next_cursor?: string | null };

export default defineCommand({
  name: "event list",
  summary:
    "Events on Luma in Copenhagen and Frederiksberg on a day or period, soonest first: Luma's Copenhagen page (meetups, talks, social runs, quizzes) and the calendars of Kani bakery (Kani Runners on Tuesday mornings), Dear World (runs, quizzes, bar nights) and Zoku Copenhagen; each event with start, end, place, price, text and its Luma page; not online events, nor ones only for members",
  args: z.object({
    from: isoDate.optional().describe("first date an event starts on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date an event starts on, YYYY-MM-DD (default: the same as --from)"),
    city: z.enum(citiesOf(LISTS)).default("kbh").describe(CITY_HELP),
    query: z.string().optional().describe("words that must all be in the title or the text (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also events whose title says they are cancelled"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return (default 40)"),
  }),
  uses: [listPlaceEvents, listCalendarItems, getEvent],
  output: z.object({ events: z.array(row), total: z.number(), complete: z.boolean(), unreadable: z.number() }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");

    const entries: Entry[] = [];
    let stopped = false;
    // Each list is soonest first: read pages until the period is passed or the list ends.
    const read = async (next: (cursor: string | undefined) => Promise<Page>) => {
      let cursor: string | undefined;
      for (let n = 0; n < MAX_PAGES; n++) {
        const page = await next(cursor);
        entries.push(...page.entries);
        const last = copenhagen(page.entries.at(-1)?.event.start_at);
        if (!page.has_more || (last && last.date > to)) return;
        if (!page.next_cursor) break;
        cursor = page.next_cursor;
      }
      stopped = true;
    };
    const { place, calendars } = LISTS[args.city]!;
    await read((cursor) => call(listPlaceEvents, { place, cursor }));
    for (const cal of calendars) await read((cursor) => call(listCalendarItems, { calendar: cal.id, cursor }));

    const { rows, unreadable } = candidates(entries, { today: now, from, to, city: args.city, includeCancelled: args.includeCancelled });
    // One request per event for its text and its tickets, only for the period's events, and no more than the limit needs.
    const events: Row[] = [];
    let checked = 0;
    for (const r of rows) {
      if (events.length === args.limit) break;
      checked++;
      const detail = await call(getEvent, { event: r.id });
      if (membersOnly(detail)) continue;
      const full = withDetail(r, detail);
      if (matches(full, args.query)) events.push(full);
    }
    const unchecked = rows.length - checked;
    return {
      source: "Luma (luma.com)",
      total: events.length + unchecked,
      // The lists hold coming events and drop one once it is over, so a period with today in it may lack some.
      complete: from > now && unreadable === 0 && !stopped && unchecked === 0,
      unreadable,
      events,
    };
  },
});
