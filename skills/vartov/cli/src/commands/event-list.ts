import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import { Failure } from "../runtime/envelope";
import getEvent from "../operations/getEvent";
import listEvents from "../operations/listEvents";
import { datesOf, forMembers, isRealDate, selectEvents, slugOf, toRow, type Row } from "../lib/events";

/** The whole calendar is about 35 events; a period of two weeks is 5 to 8 of them. */
const MAX_EVENT_PAGES = 40;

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
    "What is on at Vartov, Grundtvigsk Forum's house (Farvergade 27, Copenhagen K, by Rådhuspladsen), on a day or period, soonest first: talks, debates and conversation salons, singing evenings, folk dance, readings and concerts, each with start, end, room, price, ticket link and the event's text; not members' meetings or lecture series sold as one ticket",
  args: z.object({
    from: isoDate.optional().describe("first date an event is on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date an event is on, YYYY-MM-DD (default: the same as --from)"),
    query: z.string().optional().describe("words that must all be in the title or the text (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also events the house marks as cancelled or postponed"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return (default 40)"),
  }),
  uses: [listEvents, getEvent],
  output: z.object({ events: z.array(row), complete: z.boolean(), unreadable: z.number() }),
  run: async (args, { call, note }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const list = await call(listEvents, { type: "vartov" });
    const dates = datesOf(list.events.map((e) => e.day), now);
    const dated = list.events.map((item, i) => ({ item, date: dates[i]!, slug: slugOf(item.url)! })).filter((e) => !forMembers(e.item.title));
    // An event with no readable day or address may be in any period.
    let unreadable = dated.filter((e) => !e.date || !e.slug).length;
    const inPeriod = dated.filter((e) => e.date && e.slug && e.date >= from && e.date <= to);
    const toRead = inPeriod.slice(0, MAX_EVENT_PAGES);
    const rows: Row[] = [];
    let drift: Failure | null = null;
    let read = 0;
    // One page per event of the period, one after the other: only there are the hours, the place and the price.
    for (const { item, date, slug } of toRead) {
      try {
        const found = toRow(item, date, await call(getEvent, { slug }));
        read++;
        if (!found) unreadable++;
        else if (found !== "out") rows.push(found);
      } catch (e) {
        // One odd page is an unreadable event; Drift is when none can be read.
        if (!(e instanceof Failure) || e.kind !== "drift") throw e;
        drift ??= e;
        unreadable++;
      }
    }
    if (drift && read === 0) throw drift;
    note(`${1 + toRead.length} requests`);
    // The calendar reaches months ahead, so one with no event at all says nothing sure of the period.
    const cut = toRead.length < inPeriod.length || list.events.length === 0;
    return selectEvents(rows, { unreadable, cut }, { today: now, from, to, query: args.query, includeCancelled: args.includeCancelled, limit: args.limit });
  },
});
