import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import getEvent from "../operations/getEvent";
import listMonth from "../operations/listMonth";
import { isRealDate, monthsOf, selectEvents, withTickets, type Row } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
/** The most months one run reads, so a run stays a few requests. */
const MAX_MONTHS = 3;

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
    "What is on at Dorthea's Bar (Utterslev Torv 6, Copenhagen NV) on a day or period, soonest first, from its pretix ticket shop: pop and music quizzes, banko, speed dating, the book club, crafts nights and markets on the square, each with start, end, ticket price, whether it is sold out, and the ticket link",
  args: z.object({
    from: isoDate.optional().describe("first date an event is on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe(`last date an event is on, YYYY-MM-DD (default: the same as --from; at most ${MAX_MONTHS} calendar months in all)`),
    query: z.string().optional().describe("words that must all be in the title (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also events the bar marks as cancelled or postponed"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return (default 40)"),
  }),
  uses: [listMonth, getEvent],
  output: z.object({ events: z.array(row), total: z.number(), complete: z.boolean(), unreadable: z.number() }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const months = monthsOf(from, to);
    if (months.length > MAX_MONTHS) inputFailure(`Ask for at most ${MAX_MONTHS} calendar months at a time.`);
    const calendars = [];
    for (const month of months) calendars.push((await call(listMonth, { month })).weeks);
    const { rows, unreadable } = selectEvents(calendars, { today: now, from, to, query: args.query, includeCancelled: args.includeCancelled, limit: args.limit });
    const events: Row[] = [];
    // one request per event shown, for its price and text
    for (const r of rows.slice(0, args.limit)) {
      const full = withTickets(r, await call(getEvent, { slug: r.slug, ...(r.subevent ? { subevent: r.subevent } : {}) }));
      if (full) events.push(full);
    }
    return {
      source: "Dorthea's Bar (billetter.dortheasbar.dk)",
      total: events.length + Math.max(0, rows.length - args.limit),
      // the calendar keeps today's events, but one may be taken off the shop once it has begun
      complete: from > now && unreadable === 0 && rows.length <= args.limit,
      unreadable,
      events,
    };
  },
});
