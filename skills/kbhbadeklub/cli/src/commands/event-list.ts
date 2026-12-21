import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import listActivities from "../operations/listActivities";
import { isRealDate, selectEvents, type Entry } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
/** Pages followed at most, so a list that never ends its paging cannot loop; a page holds 200, a month about 80. */
const MAX_PAGES = 3;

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
  description: z.string().nullable(),
});

export default defineCommand({
  name: "event list",
  summary:
    "Saunagus sessions that guests can book at Københavns Badeklub's floating sauna at Fisketorvet (Kalvebod Brygge, Copenhagen V) on a day or period, soonest first: the Guest gus led by a gusmaster, usually Tuesday and Sunday evenings, 130 kr. a person, 18+, each session with start, end, price and whether it is full; not the members' gus, nor the two-hour guest sauna slots",
  args: z.object({
    from: isoDate.optional().describe("first date a session is on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date a session is on, YYYY-MM-DD (default: the same as --from)"),
    query: z.string().optional().describe("words that must all be in the title or the sauna's name (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also sessions the club marks as cancelled"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most sessions to return (default 40)"),
  }),
  uses: [listActivities],
  output: z.object({ events: z.array(row), total: z.number(), complete: z.boolean(), unreadable: z.number() }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const entries: Entry[] = [];
    let truncated = true;
    for (let page = 1; page <= MAX_PAGES; page++) {
      const r = await call(listActivities, { from, to, page: String(page) });
      entries.push(...r.data);
      if (page >= r.meta.lastPage) {
        truncated = false;
        break;
      }
    }
    return selectEvents(entries, { today: now, from, to, query: args.query, includeCancelled: args.includeCancelled, limit: args.limit, truncated });
  },
});
