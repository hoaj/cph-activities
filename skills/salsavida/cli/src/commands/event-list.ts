import { z } from "zod";
import { citiesOf, CITY_HELP } from "../../../../cities";
import { defineCommand, inputFailure } from "../runtime/command";
import listEvents from "../operations/listEvents";
import { GUIDES, isRealDate, selectEvents } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

const row = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  date: z.string().min(1),
  time: z.string().nullable(),
  endTime: z.string().nullable(),
  venue: z.string().min(1),
  address: z.string().nullable(),
  point: z.object({ lat: z.number(), lng: z.number() }).nullable(),
  area: z.string().min(1),
  dances: z.array(z.string()),
  format: z.string().nullable(),
  priceDKK: z.number().nullable(),
  free: z.boolean().nullable(),
  priceText: z.string().nullable(),
  soldOut: z.literal(true).nullable(),
  cancelled: z.boolean(),
  url: z.string().min(1),
  ticketUrl: z.string().nullable(),
  organiser: z.string().nullable(),
  organiserUrl: z.string().nullable(),
  description: z.string().nullable(),
});

export default defineCommand({
  name: "event list",
  summary:
    "Salsa and bachata socials in Copenhagen and Frederiksberg on a day or period in the next two weeks, soonest first, from Salsa Vida's guide: Salsa Libre at Kedelhallen and Havana Nights at The Old Irish Pub, Non Stop Bachata at Johannesgården, Salsa4Water and one-off parties, each date with start, end, place, price, the organiser and its link",
  args: z.object({
    from: isoDate.optional().describe("first date an event is on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date an event is on, YYYY-MM-DD (default: the same as --from)"),
    city: z.enum(citiesOf(GUIDES)).default("kbh").describe(CITY_HELP),
    query: z.string().optional().describe("words that must all be in the title, the place, the dance, the organiser or the text (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also events the guide marks as cancelled or postponed"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return (default 40)"),
  }),
  uses: [listEvents],
  output: z.object({ events: z.array(row), complete: z.boolean(), unreadable: z.number() }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    return selectEvents(await call(listEvents, { city: GUIDES[args.city]! }), { today: now, from, to, city: args.city, query: args.query, includeCancelled: args.includeCancelled, limit: args.limit });
  },
});
