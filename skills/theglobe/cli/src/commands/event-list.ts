import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import listEvents from "../operations/listEvents";
import { isRealDate, selectEvents } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

const row = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  category: z.string().min(1),
  date: z.string().min(1),
  time: z.string().nullable(),
  endTime: z.string().nullable(),
  venue: z.string().min(1),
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
    "Upcoming events at The Globe, the Irish pub at Nørregade 43 (Copenhagen K), on a day or period, soonest first: the pub quizzes in English, live music and parties such as St. Patrick's Day, with start, price and the pub's text; not the football and rugby on its screens",
  args: z.object({
    from: isoDate.optional().describe("first date an event is on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date an event is on, YYYY-MM-DD (default: the same as --from)"),
    query: z.string().optional().describe("words that must all be in the title, the category or the text (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also events the pub marks as cancelled or postponed"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return (default 40)"),
  }),
  uses: [listEvents],
  output: z.object({ events: z.array(row), complete: z.boolean(), unreadable: z.number() }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const music = await call(listEvents, { show: "80" });
    const events = await call(listEvents, { show: "82" });
    const pages = [music, events].map((p) => ({ category: p.filter, events: p.events }));
    return selectEvents(pages, { today: now, from, to, query: args.query, includeCancelled: args.includeCancelled, limit: args.limit });
  },
});
