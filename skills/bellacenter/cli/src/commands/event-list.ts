import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import listEvents from "../operations/listEvents";
import { isRealDate, selectEvents } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

const row = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  date: z.string().min(1),
  time: z.null(),
  firstDate: z.string().min(1),
  lastDate: z.string().min(1),
  venue: z.string().min(1),
  address: z.string().min(1),
  area: z.string().min(1),
  cancelled: z.boolean(),
  description: z.string().nullable(),
  url: z.string().min(1),
});

export default defineCommand({
  name: "event list",
  summary:
    "Coming public events at Bella Center Copenhagen (Ørestad) on a day or period: fairs, festivals, sports and gaming events open to everyone, one row per day of each event, soonest first, with its first and last day, description and a link to the organiser's page",
  args: z.object({
    from: isoDate.optional().describe("first date, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date, YYYY-MM-DD (default: the same as --from)"),
    includeTrade: z.boolean().default(false).describe("also trade events and congresses, which are not open to everyone"),
    includeCancelled: z.boolean().default(false).describe("also events the title marks as cancelled or postponed"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most rows to return (default 40)"),
  }),
  uses: [listEvents],
  output: z.object({ events: z.array(row), complete: z.boolean(), unreadable: z.number() }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const { cards, filters } = await call(listEvents, {});
    return selectEvents(cards, filters, {
      today: now,
      from,
      to,
      includeCancelled: args.includeCancelled,
      includeTrade: args.includeTrade,
      limit: args.limit,
    });
  },
});
