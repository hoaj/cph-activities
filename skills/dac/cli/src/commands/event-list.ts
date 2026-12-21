import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import { Failure } from "../runtime/envelope";
import getEvent from "../operations/getEvent";
import listDays from "../operations/listDays";
import { calendar, calendarIn, parentOf, type Calendar, type Item, type Parent } from "../lib/calendar";
import { addDays, forMembers, isEntry, isRealDate, selectEvents, slugOf, toRows, type Page, type Row } from "../lib/events";

/** Days asked for one by one, past the first page's week: a run of the website's asks for about 8. */
const MAX_DAY_PAGES = 40;
/** Pages of events: two weeks have about 8 different ones. */
const MAX_EVENT_PAGES = 30;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

const row = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  category: z.string().nullable(),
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
    "What is on at DAC, Dansk Arkitektur Center in BLOX (Bryghuspladsen 10, Copenhagen K), on a day or period, soonest first: guided tours in Danish and English, AfterDAC talks and films, MorgenDAC debates, the open family workshop and exhibition openings, each showing with start, end, price, ticket link and the event's text; not the exhibitions, nor what is for DAC Klub members only",
  args: z.object({
    from: isoDate.optional().describe("first date an event is on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date an event is on, YYYY-MM-DD (default: the same as --from)"),
    query: z.string().optional().describe("words that must all be in the title, the category or the text (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also events whose title says they are cancelled or postponed"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return (default 40)"),
  }),
  uses: [listDays, getEvent],
  output: z.object({ events: z.array(row), complete: z.boolean(), unreadable: z.number() }),
  run: async (args, { call, note }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    let requests = 0;
    const days = new Map<string, { page: Calendar; items: Item[] }>();
    const read = async (date?: string) => {
      const page = calendar.parse(calendarIn((await call(listDays, { date })).scripts));
      requests++;
      for (const d of page.events) days.set(d.date, { page, items: d.items });
    };
    // The page with no date has the week from today in one request; every other day is one of its own.
    if (to > from && from < addDays(now, 6)) await read();
    const items: { date: string; item: Item; parent: Parent; slug: string }[] = [];
    let unreadable = 0;
    let cut = false;
    let asked = 0;
    for (let date = from; date <= to; date = addDays(date, 1)) {
      if (!days.has(date)) {
        if (++asked > MAX_DAY_PAGES) {
          cut = true;
          break;
        }
        await read(date);
      }
      const day = days.get(date);
      // A day with no event is there with an empty list, so one that is not there was not answered.
      if (!day) unreadable++;
      for (const item of day?.items ?? []) {
        const parent = parentOf(day!.page, item);
        const slug = slugOf(item.url);
        if (!parent || !slug) unreadable++;
        else if (!isEntry(parent.eventTypeTitle) && !forMembers(parent.title)) items.push({ date, item, parent, slug });
      }
    }
    // One page per event, whatever days it is on: only there are the price and "Kun for medlemmer".
    const slugs = [...new Set(items.map((i) => i.slug))];
    if (slugs.length > MAX_EVENT_PAGES) cut = true;
    const pages = new Map<string, Page | null>();
    let drift: Failure | null = null;
    for (const slug of slugs.slice(0, MAX_EVENT_PAGES)) {
      const own = items.filter((i) => i.slug === slug);
      // The page leaves the price out on a day that is sold out.
      const { date } = own.find((i) => i.item.freeCapacity !== 0) ?? own[0]!;
      try {
        pages.set(slug, await call(getEvent, { slug, date }));
      } catch (e) {
        // One odd page is an unreadable event; Drift is when none can be read.
        if (!(e instanceof Failure) || e.kind !== "drift") throw e;
        drift ??= e;
        pages.set(slug, null);
      }
      requests++;
    }
    if (drift && [...pages.values()].every((p) => p === null)) throw drift;
    note(`${requests} requests`);
    const rows: Row[] = [];
    for (const { date, item, parent, slug } of items) {
      const page = pages.get(slug);
      if (page === undefined) continue; // past MAX_EVENT_PAGES
      const found = page && toRows(date, item, parent, page);
      if (found) rows.push(...found);
      else unreadable++;
    }
    return selectEvents(rows, { unreadable, cut }, { today: now, from, to, query: args.query, includeCancelled: args.includeCancelled, limit: args.limit });
  },
});
