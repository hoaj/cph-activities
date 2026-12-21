import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import getEvent from "../operations/getEvent";
import listEvents from "../operations/listEvents";
import { eventsIn, isRealDate, rowsOf, selectEvents, slugOf, type Row } from "../lib/events";

const MAX_EVENT_PAGES = 20; // each event's page is one request, read one at a time; the calendar holds about ten

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

const row = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  category: z.string().nullable(),
  date: z.string().min(1),
  time: z.string().nullable(),
  endTime: z.string().nullable(),
  firstDate: z.string().min(1),
  lastDate: z.string().min(1),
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
    "What is on at Nordatlantens Brygge (Strandgade 91, Christianshavn), the house of Iceland, Greenland and the Faroe Islands in Copenhagen, on a day or period, soonest first: author evenings in the literary salon NordOrd, concerts, talks, workshops and festivals (film, knitting, books), with start, end, price, the text and the ticket link; not the exhibitions",
  args: z.object({
    from: isoDate.optional().describe("first date an event is on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date an event is on, YYYY-MM-DD (default: the same as --from)"),
    query: z.string().optional().describe("words that must all be in the title, the kind or the text (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also events the house marks as cancelled or postponed"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return (default 40)"),
  }),
  uses: [listEvents, getEvent],
  output: z.object({ events: z.array(row), complete: z.boolean(), unreadable: z.number() }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const list = await call(listEvents, {});
    const { events, unreadable } = eventsIn(list.items, from, to);
    const rows: Row[] = [];
    for (const e of events.slice(0, MAX_EVENT_PAGES)) rows.push(...rowsOf(e, await call(getEvent, { id: slugOf(e.href)! })));
    return selectEvents(rows, {
      today: now, from, to, query: args.query, includeCancelled: args.includeCancelled, limit: args.limit,
      unreadable, allRead: list.next === null && events.length <= MAX_EVENT_PAGES,
    });
  },
});
