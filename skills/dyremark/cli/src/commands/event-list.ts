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

export default defineCommand({
  name: "event list",
  summary:
    "Events at Børnenes Dyremark, the children's farm in Karens Minde park in Sydhavnen, on a day or period, soonest first: Christmas tree sale and other open days, one row per day of an event that runs for several days, with opening hours, first and last day, price and a link to the event's page. The waitlist sign-up evenings (ventelisteopskrivning) are left out",
  args: z.object({
    from: isoDate.optional().describe("first date, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date, YYYY-MM-DD (default: the same as --from)"),
    includeCancelled: z.boolean().default(false).describe("also events whose title says they are cancelled (aflyst)"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most rows to return (default 40)"),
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
        firstDate: isoDate,
        lastDate: isoDate,
        venue: z.string().min(1).nullable(),
        address: z.string().min(1).nullable(),
        area: z.enum(["cph", "outside"]),
        price: z.string().min(1).nullable(),
        cancelled: z.boolean(),
        url: z.string().url(),
        description: z.string().min(1).nullable(),
      }),
    ),
  }),
  run: async (args, { call }) => {
    const from = args.from ?? today();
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
    return selectEvents(entries, { from, to, includeCancelled: args.includeCancelled, limit: args.limit, truncated });
  },
});
