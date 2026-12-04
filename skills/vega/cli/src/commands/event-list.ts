import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import listEvents from "../operations/listEvents";
import { isRealDate, selectEvents, type Entry } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
/** The calendar's page size: today every upcoming concert fits in one page. */
const PAGE_SIZE = "200";
/** Pages followed at most, so a calendar that never ends its paging cannot loop forever. */
const MAX_PAGES = 10;

export default defineCommand({
  name: "event list",
  summary:
    "Upcoming concerts at VEGA (Store VEGA, Lille VEGA and Ideal Bar, Enghavevej 40, Copenhagen V) on a day or period, soonest first, with concert start, doors, price, genres, sold-out or cancelled state, and links to the concert's page and its ticket seller",
  args: z.object({
    from: isoDate.optional().describe("first date, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date, YYYY-MM-DD (default: the same as --from)"),
    query: z.string().optional().describe("words that must all be in the title or the genres (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also concerts VEGA marks as cancelled or moved"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most concerts to return (default 40)"),
  }),
  uses: [listEvents],
  output: z.object({
    source: z.string().min(1),
    total: z.number().int().min(0),
    complete: z.boolean(),
    unreadable: z.number().int().min(0),
    events: z.array(
      z.object({
        id: z.string().min(1),
        title: z.string().min(1),
        date: isoDate,
        time: hhmm.nullable(),
        doorsOpen: hhmm.nullable(),
        venue: z.string().min(1),
        address: z.string().min(1),
        area: z.string().min(1),
        priceDKK: z.number().min(0).nullable(),
        genres: z.array(z.string().min(1)),
        status: z.string().min(1).nullable(),
        soldOut: z.boolean(),
        cancelled: z.boolean(),
        url: z.string().url(),
        ticketUrl: z.string().min(1).nullable(),
        description: z.string().min(1).nullable(),
      }),
    ),
  }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const entries: Entry[] = [];
    let truncated = true;
    for (let page = 1; page <= MAX_PAGES; page++) {
      const r = await call(listEvents, { page: String(page), limit: PAGE_SIZE });
      entries.push(...r.data);
      if (!r.hasNextPage) {
        truncated = false;
        break;
      }
    }
    return selectEvents(entries, { today: now, from, to, query: args.query, includeCancelled: args.includeCancelled, limit: args.limit, truncated });
  },
});
