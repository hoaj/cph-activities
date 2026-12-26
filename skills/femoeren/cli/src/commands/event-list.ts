import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import listEvents from "../operations/listEvents";
import { addDays, isRealDate, selectEvents, type Entry } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
/** The calendar's largest page. */
const PAGE_SIZE = "50";
/** Pages followed at most, so a calendar that never ends its paging cannot loop forever. */
const MAX_PAGES = 20;
/** robots.txt asks for 3 seconds between requests (Crawl-delay: 3). Tests set it to 0. */
export const pause = { ms: 3_000 };

export default defineCommand({
  name: "event list",
  summary:
    "Concerts of Musikforeningen 5-øren, the music association on Amager, on a day or period, soonest first: rock, blues, jazz and tribute bands at Poolen, Kulturhuset Islands Brygge, Skottegårdsskolen and other halls, with time, place, price, sold out, and links to the concert's page and its tickets",
  args: z.object({
    from: isoDate.optional().describe("first date, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date, YYYY-MM-DD (default: the same as --from)"),
    includeCancelled: z.boolean().default(false).describe("also concerts whose title says they are cancelled (aflyst)"),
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
        venue: z.string().min(1).nullable(),
        address: z.string().min(1).nullable(),
        area: z.enum(["kbh", "outside"]),
        price: z.string().min(1).nullable(),
        soldOut: z.boolean(),
        cancelled: z.boolean(),
        url: z.string().url(),
        ticketUrl: z.string().min(1).nullable(),
        description: z.string().min(1).nullable(),
      }),
    ),
  }),
  run: async (args, { call }) => {
    const from = args.from ?? today();
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    // The calendar returns only concerts that end by the end of end_date: a day more keeps one that goes on past midnight.
    const window = { start_date: from, end_date: addDays(to, 1), per_page: PAGE_SIZE };
    const entries: Entry[] = [];
    let truncated = true;
    for (let page = 1; page <= MAX_PAGES; page++) {
      if (page > 1 && pause.ms) await new Promise((r) => setTimeout(r, pause.ms));
      const r = await call(listEvents, { ...window, page: String(page) });
      entries.push(...r.events);
      // a page after the last one answers 404, so never ask for it
      if (page >= r.total_pages) {
        truncated = false;
        break;
      }
    }
    return selectEvents(entries, { from, to, includeCancelled: args.includeCancelled, limit: args.limit, truncated });
  },
});
