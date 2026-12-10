import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import listEvents from "../operations/listEvents";
import { isRealDate, selectEvents } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

export default defineCommand({
  name: "event list",
  summary:
    "Upcoming salsa socials, matinées and workshops at Copenhagen Salsa Academy (Vanløse, Copenhagen) on a day or period, soonest first, with start time, entry price when the page states it, the event's text and its ticket link",
  args: z.object({
    from: isoDate.optional().describe("first date an event starts on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date an event starts on, YYYY-MM-DD (default: the same as --from)"),
    query: z.string().optional().describe("words that must all be in the title (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also events the page marks as cancelled or postponed"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return (default 40)"),
  }),
  uses: [listEvents],
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const { cards } = await call(listEvents, {});
    return selectEvents(cards, { today: now, from, to, query: args.query, includeCancelled: args.includeCancelled, limit: args.limit });
  },
});
