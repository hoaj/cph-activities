import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import listEvents from "../operations/listEvents";
import { isRealDate, selectEvents } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

export default defineCommand({
  name: "event list",
  summary:
    "Upcoming events at Rört (sauna, café and movement studio, Thoravej 35, Copenhagen NV) on a day or period, soonest first: community evenings, sauna rituals, workshops, courses, family classes and retreats, with start and end, category, price, sold-out or cancelled state, and links to the event and its booking",
  args: z.object({
    from: isoDate.optional().describe("first date an event starts on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date an event starts on, YYYY-MM-DD (default: the same as --from)"),
    includeCancelled: z.boolean().default(false).describe("also events Rört marks as cancelled or postponed"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return (default 40)"),
  }),
  uses: [listEvents],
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
        time: hhmm.nullable(),
        endDate: isoDate.nullable(),
        endTime: hhmm.nullable(),
        venue: z.string().min(1),
        address: z.string().min(1),
        area: z.string().min(1),
        category: z.string().min(1).nullable(),
        summary: z.string().min(1).nullable(),
        priceDKK: z.number().min(0).nullable(),
        priceText: z.string().min(1).nullable(),
        free: z.boolean().nullable(),
        soldOut: z.boolean(),
        cancelled: z.boolean(),
        url: z.string().url(),
        ticketUrl: z.string().min(1).nullable(),
        description: z.string().min(1).nullable(),
      }),
    ),
  }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const { ld, cards } = await call(listEvents, {});
    return selectEvents(ld["@graph"], cards, { today: now, from, to, includeCancelled: args.includeCancelled, limit: args.limit });
  },
});
