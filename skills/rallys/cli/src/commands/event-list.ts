import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import listEvents from "../operations/listEvents";
import { isRealDate, selectEvents } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

const row = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/).nullable(),
  venue: z.string().min(1),
  address: z.string().min(1).nullable(),
  area: z.literal("cph"),
  priceDKK: z.number().min(0).nullable(),
  free: z.boolean().nullable(),
  priceText: z.string().min(1).nullable(),
  soldOut: z.null(),
  cancelled: z.boolean(),
  description: z.string().min(1).nullable(),
  url: z.string().min(1),
  ticketUrl: z.string().min(1).nullable(),
});

export default defineCommand({
  name: "event list",
  summary:
    "Upcoming events at Rallys (café and craft beer bar, Mozartsvej 9, Sydhavnen): pub quizzes, tap takeovers and the like, from the events list on rallys.dk, on a day or period, soonest first, with start time, place, price, the host's text and the event's Facebook link when given",
  args: z.object({
    from: isoDate.optional().describe("first date, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date, YYYY-MM-DD (default: the same as --from)"),
    includeCancelled: z.boolean().default(false).describe("also cancelled events (the page marks none, so this changes nothing)"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return (default 40)"),
  }),
  uses: [listEvents],
  output: z.object({
    source: z.string().min(1),
    total: z.number().int().min(0),
    complete: z.boolean(),
    unreadable: z.number().int().min(0),
    events: z.array(row),
  }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const { items } = await call(listEvents, {});
    return selectEvents(items, { today: now, from, to, includeCancelled: args.includeCancelled, limit: args.limit });
  },
});
