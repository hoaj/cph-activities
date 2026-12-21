import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import getEvent from "../operations/getEvent";
import listEvents from "../operations/listEvents";
import { codeOf, isRealDate, selectEvents, withDetail, type Row } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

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
    "What is on at Amager Records (Amagerbrogade 135, Amager), the second-hand record shop with a café and bar, on a day or period, soonest first: small concerts in the shop, often jazz, each with its start, ticket price, sold-out state, the act's text and the place2book ticket link",
  args: z.object({
    from: isoDate.optional().describe("first date an event is on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date an event is on, YYYY-MM-DD (default: the same as --from)"),
    query: z.string().optional().describe("words that must all be in the title (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also events the shop marks as cancelled or postponed"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return (default 40)"),
  }),
  uses: [listEvents, getEvent],
  output: z.object({ events: z.array(row), complete: z.boolean(), unreadable: z.number() }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const list = selectEvents(await call(listEvents, {}), { today: now, from, to, query: args.query, includeCancelled: args.includeCancelled, limit: args.limit });
    // One request per event returned, one after the other, for its price and text.
    const events: Row[] = [];
    for (const r of list.events) {
      const full = withDetail(r, await call(getEvent, { seccode: codeOf(r) }));
      if (full) events.push(full);
    }
    return { ...list, total: list.total - (list.events.length - events.length), events };
  },
});
