import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import listShows from "../operations/listShows";
import { isRealDate, selectEvents } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

export default defineCommand({
  name: "event list",
  summary:
    "Upcoming English-language improv comedy shows of ICC – Improv Comedy Copenhagen (The ICC Theatre, Frederiksholms Kanal 2, Copenhagen K, and its other venues) on a day or period, soonest first, with start and end, venue, sold-out state, age limit, description and a link to the show's booking page",
  args: z.object({
    from: isoDate.optional().describe("first date, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date, YYYY-MM-DD (default: the same as --from)"),
    query: z.string().optional().describe("words that must all be in the title or the venue (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also shows marked as cancelled (the page takes a cancelled show off, so this changes nothing today)"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most shows to return (default 40)"),
  }),
  uses: [listShows],
  output: z.object({
    source: z.string().min(1),
    total: z.number().int().min(0),
    complete: z.boolean(),
    unreadable: z.number().int().min(0),
    events: z.array(
      z.object({
        id: z.string().min(1),
        title: z.string().min(1),
        date: isoDate,
        time: hhmm,
        endTime: hhmm.nullable(),
        venue: z.string().min(1),
        address: z.string().min(1).nullable(),
        area: z.string().min(1),
        soldOut: z.boolean(),
        cancelled: z.boolean(),
        ageFrom: z.number().int().positive().nullable(),
        url: z.string().url(),
        ticketUrl: z.string().url(),
        description: z.string().min(1).nullable(),
      }),
    ),
  }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const { cards } = await call(listShows, {});
    return selectEvents(cards, { today: now, from, to, query: args.query, includeCancelled: args.includeCancelled, limit: args.limit });
  },
});
