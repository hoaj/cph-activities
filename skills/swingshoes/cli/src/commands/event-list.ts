import { z } from "zod";
import { CITY_HELP, CITY_IDS } from "../../../../cities";
import { defineCommand, inputFailure } from "../runtime/command";
import listEvents from "../operations/listEvents";
import { isRealDate, selectEvents } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

const row = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  kind: z.enum(["dance", "music", "workshop"]),
  genres: z.array(z.string()),
  organiser: z.string().nullable(),
  date: z.string().min(1),
  time: z.string().nullable(),
  endTime: z.string().nullable(),
  venue: z.string().min(1),
  address: z.string().min(1),
  point: z.object({ lat: z.number(), lng: z.number() }).nullable(),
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
    "Swing dancing in Copenhagen and Frederiksberg, or in another city with --city, on a day or period, soonest first, from SwingShoes' calendar of every organiser: free social dances (lindy hop, balboa, shag, blues, boogie woogie), swing and jazz concerts and jams, parties and single beginner workshops, with start, end, venue, address and price; not weekly courses or what needs a membership",
  args: z.object({
    from: isoDate.optional().describe("first date an event is on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date an event is on, YYYY-MM-DD (default: the same as --from)"),
    query: z.string().optional().describe("words that must all be in the title, the genres, the organiser, the venue or the text (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also events the calendar marks as cancelled or postponed"),
    city: z.enum(CITY_IDS).default("kbh").describe(CITY_HELP),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return (default 40)"),
  }),
  uses: [listEvents],
  output: z.object({ events: z.array(row), complete: z.boolean(), unreadable: z.number() }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const { events, addresses } = await call(listEvents, {});
    return selectEvents(events, addresses, { today: now, from, to, query: args.query, includeCancelled: args.includeCancelled, city: args.city, limit: args.limit });
  },
});
