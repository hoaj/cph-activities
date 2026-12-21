import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import listSessions from "../operations/listSessions";
import { isRealDate, selectEvents } from "../lib/events";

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
    "Gus-gus-gus sessions in Frederiksberg Kurbad at Frederiksberg Svømmehal (Helgesvej 29, Frederiksberg) on a day or period, soonest first: 65 minutes in the spa bath with three guided saunagus, a single ticket bought online, each session with start, end, price, free places and the booking link; today and 30 days on",
  args: z.object({
    from: isoDate.optional().describe("first date a session is on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date a session is on, YYYY-MM-DD (default: the same as --from)"),
    query: z.string().optional().describe("words that must all be in the title or the text (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also sessions the list marks as cancelled"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most sessions to return (default 40)"),
  }),
  uses: [listSessions],
  output: z.object({ events: z.array(row), complete: z.boolean(), unreadable: z.number() }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const page = await call(listSessions, { type: "266" });
    return selectEvents(page, { today: now, from, to, query: args.query, includeCancelled: args.includeCancelled, limit: args.limit });
  },
});
