import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import getHome, { EVENTS_APP } from "../operations/getHome";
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
    "What is on at Knock Knock Comedy Club (Vimmelskaftet 41, Strøget, Copenhagen K) on a day or period, soonest first: its stand-up comedy shows in Danish and English (open mics, Mandags Grin, Knock Knock Night, Late Night Comedy, test shows), each show with start, end, ticket price, sold out and the page to buy tickets on",
  args: z.object({
    from: isoDate.optional().describe("first date a show is on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date a show is on, YYYY-MM-DD (default: the same as --from)"),
    query: z.string().optional().describe("words that must all be in the title or the text (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also shows the club marks as cancelled"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most shows to return (default 40)"),
  }),
  uses: [getHome],
  output: z.object({ events: z.array(row), total: z.number(), complete: z.boolean(), unreadable: z.number() }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const page = await call(getHome, {});
    return selectEvents(Object.values(page.warmup.appsWarmupData[EVENTS_APP]), {
      today: now, from, to, query: args.query, includeCancelled: args.includeCancelled, limit: args.limit,
    });
  },
});
