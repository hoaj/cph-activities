import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import getEnglishEvent from "../operations/getEnglishEvent";
import getEvent from "../operations/getEvent";
import listEnglishEvents from "../operations/listEnglishEvents";
import listEvents from "../operations/listEvents";
import { clockOf, isRealDate, isWanted, rowsOf, selectEvents, slugOf, weeklyDates, type Found } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

const row = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  tags: z.array(z.string()),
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
    "What is on at Designmuseum Danmark (Bredgade 68, Copenhagen K) on a day or period, soonest first: the Sunday guided tours in Danish and in English, morning talks, talk shows, workshops, the knitting club and family days, each showing with start, end, room, price and the ticket link; not the exhibitions, nor what is only for holders of an annual pass",
  args: z.object({
    from: isoDate.optional().describe("first date an event is on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date an event is on, YYYY-MM-DD (default: the same as --from)"),
    query: z.string().optional().describe("words that must all be in the title or the text (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also events the museum marks as cancelled or postponed"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return (default 40)"),
  }),
  uses: [listEvents, getEvent, listEnglishEvents, getEnglishEvent],
  output: z.object({ events: z.array(row), complete: z.boolean(), unreadable: z.number() }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const period = { today: now, from, to };
    const found: Found[] = [];
    // One page per event that may be on in the period, one after the other: the calendar holds a handful.
    const { events } = await call(listEvents, {});
    for (const e of events) {
      if (!isWanted(e, period)) continue;
      const id = slugOf(e.href);
      found.push(id ? rowsOf(e, await call(getEvent, { id }), period) : { rows: [], unreadable: true });
    }
    // The English calendar repeats the Danish one's events; only a weekly tour at an hour of its own is another event.
    const hours = events.filter((e) => e.kind === "permanent").map((e) => clockOf(e.time));
    for (const e of (await call(listEnglishEvents, {})).events) {
      if (e.kind !== "permanent" || hours.includes(clockOf(e.time)) || !isWanted(e, period) || weeklyDates(e, from, to).length === 0) continue;
      const id = slugOf(e.href);
      found.push(id ? rowsOf(e, await call(getEnglishEvent, { id }), period, "en") : { rows: [], unreadable: true });
    }
    return selectEvents(found, { ...period, query: args.query, includeCancelled: args.includeCancelled, limit: args.limit });
  },
});
