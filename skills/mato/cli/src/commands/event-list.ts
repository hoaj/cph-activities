import { z } from "zod";
import { citiesOf, CITY_HELP } from "../../../../cities";
import { defineCommand, inputFailure } from "../runtime/command";
import listDay from "../operations/listDay";
import listDayCategories from "../operations/listDayCategories";
import { CATEGORIES, LISTINGS, MAX_PAGES, NIGHT, datesOf, dayBefore, daySlug, isRealDate, selectEvents, timing, type Entry, type Listing } from "../lib/events";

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
  area: z.string().min(1),
  priceDKK: z.number().nullable(),
  free: z.boolean().nullable(),
  priceText: z.string().nullable(),
  soldOut: z.literal(true).nullable(),
  cancelled: z.boolean(),
  url: z.string().min(1),
  ticketUrl: z.string().nullable(),
  categories: z.array(z.string()),
  description: z.string().nullable(),
});

export default defineCommand({
  name: "event list",
  summary:
    "What MATO (ma.to) lists in Copenhagen on a day or period, soonest first: events it collects from venues' and organisers' Instagram posts (bars, clubs, saunas, workshops, food, film, sport), each with start, venue, price and a link to its Instagram post; only those in Københavns and Frederiksberg Kommune",
  args: z.object({
    from: isoDate.optional().describe("first date an event is on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date an event is on, YYYY-MM-DD (default: the same as --from)"),
    city: z.enum(citiesOf(LISTINGS)).default("kbh").describe(CITY_HELP),
    query: z.string().optional().describe("words that must all be in the title, the venue or the text (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also events whose title says they are cancelled"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return (default 40)"),
  }),
  uses: [listDay, listDayCategories],
  output: z.object({ events: z.array(row), total: z.number(), complete: z.boolean(), unreadable: z.number() }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");

    const city = LISTINGS[args.city]!.path;
    const started = Date.now();
    let pages = 0;
    let cut = false;
    const page = async (read: () => Promise<Listing>): Promise<Listing | null> => {
      if (pages >= MAX_PAGES || (pages > 0 && Date.now() - started >= timing.maxMs)) return null;
      if (pages++ > 0) await Bun.sleep(timing.pauseMs);
      return read();
    };

    // Each day's own page first, so every day gets its first events before any day is read whole.
    const days: { day: string; total: number; seen: Map<string, Entry> }[] = [];
    for (const date of datesOf(from, to)) {
      const day = daySlug(date);
      const listing = await page(() => call(listDay, { city, day }));
      if (!listing) {
        cut = true;
        break;
      }
      days.push({ day, total: listing.total, seen: new Map(listing.events.map((e) => [e.id, e])) });
    }
    // MATO lists a night's events that start after midnight on the day before only: the first day's are on a day not asked.
    let night: Entry[] = [];
    if (from > now) {
      const listing = await page(() => call(listDayCategories, { city, day: daySlug(dayBefore(from)), categories: NIGHT }));
      if (!listing || listing.total > listing.events.length) cut = true;
      night = listing?.events ?? [];
    }
    // A day with more events than its page shows is read again by halves of the categories, a cut half in two again.
    for (const d of days) {
      const queue: string[][] = CATEGORIES.map((half) => [...half]);
      while (d.seen.size < d.total && queue.length > 0) {
        const group = queue.shift()!;
        const listing = await page(() => call(listDayCategories, { city, day: d.day, categories: group.join("+") }));
        if (!listing) break;
        for (const e of listing.events) d.seen.set(e.id, e);
        if (listing.total > listing.events.length && group.length > 1) {
          const half = Math.ceil(group.length / 2);
          queue.push(group.slice(0, half), group.slice(half));
        }
      }
      // An event in no category, a single category with more than a page, or the run's last page leaves events out.
      if (d.seen.size < d.total) cut = true;
    }

    const entries = [...night, ...days.flatMap((d) => [...d.seen.values()])];
    return selectEvents(entries, { today: now, from, to, city: args.city, query: args.query, includeCancelled: args.includeCancelled, limit: args.limit, cut });
  },
});
