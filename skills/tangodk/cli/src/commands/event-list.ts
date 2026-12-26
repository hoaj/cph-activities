import { z } from "zod";
import { citiesOf, CITY_HELP } from "../../../../cities";
import { defineCommand, inputFailure } from "../runtime/command";
import getCalendar from "../operations/getCalendar";
import { isRealDate, readCalendar } from "../lib/calendar";
import { EVENINGS, selectEvents } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

const row = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  kind: z.string().min(1),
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
    "Milongas and practicas (Argentine tango: social dance evenings and practice sessions) in Copenhagen and Frederiksberg on a day or period, soonest first, from tango.dk's calendar: start, end and place; the calendar shows five weeks from this week's Monday",
  args: z.object({
    from: isoDate.optional().describe("first date an event is on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date an event is on, YYYY-MM-DD (default: the same as --from)"),
    city: z.enum(citiesOf(EVENINGS)).default("kbh").describe(CITY_HELP),
    query: z.string().optional().describe("words that must all be in the title, the kind (milonga, practica) or the venue (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also events the calendar marks as cancelled"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return (default 40)"),
  }),
  uses: [getCalendar],
  output: z.object({ events: z.array(row), complete: z.boolean(), unreadable: z.number(), shownTo: z.string().min(1), unplaced: z.array(z.string()) }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const { rows } = await call(getCalendar, {});
    // the Operation's Contract has read the table once already
    return selectEvents(readCalendar(rows)!, { today: now, from, to, city: args.city, query: args.query, includeCancelled: args.includeCancelled, limit: args.limit });
  },
});
