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
const MAX_PAGES = 10;

const row = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  date: isoDate,
  time: hhmm.nullable(),
  endTime: hhmm.nullable(),
  venue: z.string().min(1),
  address: z.string().nullable(),
  area: z.literal("kbh"),
  priceDKK: z.number().nullable(),
  free: z.boolean().nullable(),
  priceText: z.string().nullable(),
  soldOut: z.literal(true).nullable(),
  cancelled: z.boolean(),
  category: z.string().min(1).nullable(),
  url: z.string().min(1),
  ticketUrl: z.string().nullable(),
  description: z.string().nullable(),
});

export default defineCommand({
  name: "event list",
  summary:
    "What is on at Tapperiet BRUS, To Øl's brewpub on Guldbergsgade on Nørrebro, on a day or period, soonest first: DJ nights on Fridays and Saturdays, beer days such as Baltic Porter Day, beer releases and the street party, each with start, end, price and a link to the event's page. Closing notices, the weeks-long Christmas menu and members-only sessions are left out",
  args: z.object({
    from: isoDate.optional().describe("first date an event is on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date an event is on, YYYY-MM-DD (default: the same as --from)"),
    query: z.string().optional().describe("words that must all be in the title or the text (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also events whose title says they are cancelled or postponed"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return (default 40)"),
  }),
  uses: [listEvents],
  output: z.object({
    source: z.string().min(1),
    total: z.number().int().min(0),
    complete: z.boolean(),
    unreadable: z.number().int().min(0),
    events: z.array(row),
  }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    // The calendar leaves out an event that ends on the ends_after day itself, so ask from the day before and a day past
    // the end; the rows are cut to from..to afterwards.
    const window = { ends_after: addDays(from, -1), starts_before: addDays(to, 1), per_page: PAGE_SIZE };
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
