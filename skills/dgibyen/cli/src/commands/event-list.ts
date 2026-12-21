import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import listHolds from "../operations/listHolds";
import { SAUNAGUS, dateOf, isRealDate, moreQuery, selectEvents, type Hold } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
/**
 * The most pages one run reads: 48 holds a page, two cover a month and more. Without the site's session the next page
 * is the second one; what a third would be is not known, so a period past the second page is not complete.
 */
const MAX_PAGES = 2;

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
    "Saunagus at DGI Byen's Saunahuset in Vandkulturhuset (Tietgensgade 65, Copenhagen V) on a day or period, soonest first: the regular 40, 60 and 80 minute classes and the themed saunagus events, each with start, end, gusmester, drop-in price and whether it is full; booking is on the site",
  args: z.object({
    from: isoDate.optional().describe("first date a saunagus is on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date a saunagus is on, YYYY-MM-DD (default: the same as --from)"),
    query: z.string().optional().describe("words that must all be in the title, the place or the gusmester's name (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also holds the list marks as cancelled"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return (default 40)"),
  }),
  uses: [listHolds],
  output: z.object({ events: z.array(row), complete: z.boolean(), unreadable: z.number() }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const holds: Hold[] = [];
    let page = await call(listHolds, { kategori: SAUNAGUS });
    let stopped = false;
    let before = "";
    for (let read = 1; ; read++) {
      holds.push(...page.holds);
      const days = page.holds.map((h) => (h.lines ?? []).map(dateOf).find(Boolean)).filter((d): d is string => !!d);
      // The list runs in date order: a page that starts before the last one ended is no next page of it.
      if ((days[0] ?? before) < before) stopped = true;
      before = days.at(-1) ?? before;
      const next = moreQuery(page.more);
      if (stopped || !next || before > to) break;
      if (read >= MAX_PAGES) {
        stopped = true;
        break;
      }
      page = await call(listHolds, { kategori: SAUNAGUS, ...next });
    }
    return selectEvents(holds, { today: now, from, to, query: args.query, includeCancelled: args.includeCancelled, limit: args.limit, stopped });
  },
});
