import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import listEvents from "../operations/listEvents";
import { addDays, isRealDate, selectEvents, type Entry } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
/** The calendar's largest page: about two months of the bar's events. */
const PAGE_SIZE = "50";
/** Pages followed at most, so a calendar that never ends its paging cannot loop forever. */
const MAX_PAGES = 6;

const row = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  date: z.string().min(1),
  time: z.string().nullable(),
  endTime: z.string().nullable(),
  venue: z.string().min(1),
  address: z.string().nullable(),
  area: z.string().min(1),
  categories: z.array(z.string()),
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
    "What is on at Kellervenner, the cellar bar at Hollænderdybet 1 on Amagerbro (Copenhagen S), on a day or period, soonest first: live music, stand-up comedy, DJ nights, jam nights, bingo and music bingo, impro, each with start, price, whether it is sold out and the ticket link; closed days and private parties are left out",
  args: z.object({
    from: isoDate.optional().describe("first date an event is on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date an event is on, YYYY-MM-DD (default: the same as --from)"),
    query: z.string().optional().describe("words that must all be in the title, the categories or the text (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also events the bar marks as cancelled or postponed"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return (default 40)"),
  }),
  uses: [listEvents],
  output: z.object({ events: z.array(row), total: z.number(), complete: z.boolean(), unreadable: z.number() }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    // The calendar's day runs from 04:00 to 04:00, so what begins at 01:00 on --from is found only by asking from the day before.
    const window = { ends_after: addDays(from, -2), starts_before: to, per_page: PAGE_SIZE };
    const entries: Entry[] = [];
    let truncated = true;
    for (let page = 1; page <= MAX_PAGES; page++) {
      const r = await call(listEvents, { ...window, page: String(page) });
      entries.push(...r.events);
      // a page after the last one answers 404, so never ask for it
      if (page >= r.total_pages) {
        truncated = false;
        break;
      }
    }
    return selectEvents(entries, { today: now, from, to, query: args.query, includeCancelled: args.includeCancelled, limit: args.limit, truncated });
  },
});
