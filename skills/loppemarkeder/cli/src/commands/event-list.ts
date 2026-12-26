import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import listEvents from "../operations/listEvents";
import { addDays, isRealDate, MARGIN_DAYS, selectEvents, type Entry } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
/** The calendar's largest page. */
const PAGE_SIZE = "50";
/** Pages followed at most, so a calendar that never ends its paging cannot loop forever. */
const MAX_PAGES = 20;

export default defineCommand({
  name: "event list",
  summary:
    "Flea markets, Christmas markets and other markets in Copenhagen (Københavns and Frederiksberg Kommune), or in all of Denmark with --include-outside, on a day or period from the national calendar Loppemarkeder.dk, soonest first, with opening hours, place and address, the site's categories, and links to the market's page and the organiser's own (often Facebook)",
  args: z.object({
    from: isoDate.optional().describe("first date, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date, YYYY-MM-DD (default: the same as --from)"),
    includeCancelled: z.boolean().default(false).describe("also markets whose title says they are cancelled (aflyst)"),
    includeOutside: z.boolean().default(false).describe("also markets outside Copenhagen (Københavns and Frederiksberg Kommune), in all of Denmark: `postcode` says where"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most market days to return (default 40)"),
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
        endTime: hhmm.nullable(),
        endDate: isoDate,
        venue: z.string().min(1).nullable(),
        address: z.string().min(1).nullable(),
        postcode: z.string().min(1).nullable(),
        area: z.string().min(1),
        categories: z.array(z.string().min(1)),
        price: z.string().min(1).nullable(),
        cancelled: z.boolean(),
        url: z.string().url(),
        website: z.string().min(1).nullable(),
        description: z.string().min(1).nullable(),
      }),
    ),
  }),
  run: async (args, { call }) => {
    const from = args.from ?? today();
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    // The calendar returns only markets that start and end inside the asked period, so ask wider and keep the days that fall in it.
    const window = { start_date: addDays(from, -MARGIN_DAYS), end_date: addDays(to, MARGIN_DAYS), per_page: PAGE_SIZE };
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
    return selectEvents(entries, { from, to, includeCancelled: args.includeCancelled, includeOutside: args.includeOutside, limit: args.limit, truncated });
  },
});
