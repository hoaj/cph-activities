import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import getEvent from "../operations/getEvent";
import listEvents from "../operations/listEvents";
import { isExhibition, isRealDate, rowsOf, selectEvents, slugOf, type Hours } from "../lib/events";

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
  room: z.string().nullable(),
  address: z.string().min(1),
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
    "What is on at Rundetaarn, the Round Tower (Købmagergade 52A, Copenhagen K) on a day or period, soonest first: concerts, talks and other events, and the evenings the observatory at the top is open for stargazing, each with start, end, room and price; not the exhibitions",
  args: z.object({
    from: isoDate.optional().describe("first date an event is on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date an event is on, YYYY-MM-DD (default: the same as --from)"),
    query: z.string().optional().describe("words that must all be in the title, the kind or the text (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also events the tower marks as cancelled or postponed"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return (default 40)"),
  }),
  uses: [listEvents, getEvent],
  output: z.object({ events: z.array(row), complete: z.boolean(), unreadable: z.number() }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const list = await call(listEvents, {});
    const hours: Hours[] | null = list.about?.["@graph"].find((g) => g.openingHoursSpecification)?.openingHoursSpecification ?? null;
    const found = [];
    // One page per event that is not an exhibition, one after the other: the list holds a handful.
    for (const item of list.events) {
      if (isExhibition(item)) continue;
      const slug = slugOf(item.url);
      if (!slug) {
        found.push({ rows: [], unreadable: true });
        continue;
      }
      found.push(rowsOf(item, await call(getEvent, { id: slug }), hours, from, to));
    }
    return selectEvents(found, { today: now, from, to, query: args.query, includeCancelled: args.includeCancelled, limit: args.limit });
  },
});
