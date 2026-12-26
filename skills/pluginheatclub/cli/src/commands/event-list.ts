import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import getBuyPage from "../operations/getBuyPage";
import listClasses from "../operations/listClasses";
import { isRealDate, selectEvents, type BuyPage } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

const row = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  date: z.string().min(1),
  time: z.string().min(1),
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
  url: z.string().min(1),
  ticketUrl: z.string().min(1),
  description: z.string().nullable(),
});

export default defineCommand({
  name: "event list",
  summary:
    "Saunagus and events at Plugin Heat Club in Copenhagen (Sydhavn, Amager and 1 Hotel in Krystalgade) on a day or period, soonest first: each session with start, end, the price of a single ticket and whether it is sold out",
  args: z.object({
    from: isoDate.optional().describe("first date a session is on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date a session is on, YYYY-MM-DD (default: the same as --from)"),
    query: z.string().optional().describe("words that must all be in the title, the place or the text (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also sessions the club has cancelled"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most sessions to return (default 40)"),
  }),
  uses: [listClasses, getBuyPage],
  output: z.object({ events: z.array(row), complete: z.boolean(), unreadable: z.number() }),
  run: async (args, { call }) => {
    const from = args.from ?? today();
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const { next, results } = await call(listClasses, { from, to });
    // A location's tickets only when it has a session in the period
    const pages = new Map<string, BuyPage>();
    for (const location of new Set(results.map((c) => c.location.id))) pages.set(location, await call(getBuyPage, { location }));
    return selectEvents(results, pages, { query: args.query, includeCancelled: args.includeCancelled, limit: args.limit, lastPage: next === null });
  },
});
