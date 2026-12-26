import { z } from "zod";
import { citiesOf, CITY_HELP } from "../../../../cities";
import { defineCommand, inputFailure } from "../runtime/command";
import getFutureRoster from "../operations/getFutureRoster";
import listCancellations from "../operations/listCancellations";
import { EVENTS, isRealDate, selectEvents, type Roster } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

export default defineCommand({
  name: "event list",
  summary:
    "The parkruns in Copenhagen (Fælledparken, Amager Fælled, Amager Strandpark, Damhusengen) on a day or period: free, timed 5 km runs or walks every Saturday at 09:00 and on extra days such as New Year's Day, with cancellations and a link to the event's page",
  args: z.object({
    from: isoDate.optional().describe("first date, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date, YYYY-MM-DD (default: the same as --from)"),
    includeCancelled: z.boolean().default(false).describe("also runs parkrun has cancelled"),
    city: z.enum(citiesOf(EVENTS)).default("kbh").describe(CITY_HELP),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most runs to return (default 40)"),
  }),
  uses: [listCancellations, getFutureRoster],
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
        time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
        venue: z.string().min(1),
        address: z.string().min(1).nullable(),
        point: z.object({ lat: z.number(), lng: z.number() }),
        area: z.string().min(1),
        priceDKK: z.number().min(0),
        soldOut: z.boolean(),
        cancelled: z.boolean(),
        url: z.string().url(),
        ticketUrl: z.null(),
        description: z.string().min(1),
      }),
    ),
  }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const cancellations = await call(listCancellations, {});
    const rosters: Roster[] = [];
    for (const event of EVENTS[args.city]!) {
      const r = await call(getFutureRoster, { event: event.slug });
      rosters.push({ event, cells: r.dates });
    }
    return selectEvents(rosters, cancellations, { today: now, from, to, includeCancelled: args.includeCancelled, city: args.city, limit: args.limit });
  },
});
