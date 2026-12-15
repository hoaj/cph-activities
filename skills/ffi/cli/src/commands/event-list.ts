import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import queryOccurrences from "../operations/queryOccurrences";
import listItems from "../operations/listItems";
import listFilters from "../operations/listFilters";
import { addDays, isRealDate, selectEvents, SOURCE_ID, TIME_ZONE, type Event, type Occurrence } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: TIME_ZONE });
/** Pages of occurrences read at most; the range mode has answered all on one so far. */
const MAX_PAGES = 10;
/** Event ids asked for at once. */
const IDS_PER_CALL = 50;

const row = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/).nullable(),
  endTime: z.string().regex(/^\d{2}:\d{2}$/).nullable(),
  venue: z.string().min(1),
  address: z.string().min(1).nullable(),
  area: z.literal("cph"),
  types: z.array(z.string()),
  priceDKK: z.null(),
  free: z.literal(true).nullable(),
  priceText: z.null(),
  soldOut: z.literal(true).nullable(),
  cancelled: z.boolean(),
  description: z.string().min(1).nullable(),
  url: z.string().min(1),
  ticketUrl: z.string().min(1).nullable(),
});

export default defineCommand({
  name: "event list",
  summary:
    "Events of Folkekirken for Internationals (FFI), the Danish church's English-language congregation in Copenhagen: Sunday jazz services, babysalmesang, playroom, concerts, grief and men's groups, from its calendar on kobenhavnsstift.dk, on a day or period, soonest first, with start and end time, place and address, event type, the calendar's text and a sign-up link when given",
  args: z.object({
    from: isoDate.optional().describe("first date, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date, YYYY-MM-DD (default: the same as --from)"),
    includeCancelled: z.boolean().default(false).describe("also events whose title says they are cancelled"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return (default 40)"),
  }),
  uses: [queryOccurrences, listItems, listFilters],
  output: z.object({
    source: z.string().min(1),
    total: z.number().int().min(0),
    complete: z.boolean(),
    unreadable: z.number().int().min(0),
    events: z.array(row),
  }),
  run: async (args, { call }) => {
    const from = args.from ?? today();
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    // A day on each side: the calendar keeps each event's clock in its own time zone, so a start near midnight
    // may fall on another date in Copenhagen. The rows are cut to the asked dates afterwards.
    const occurrences: Occurrence[] = [];
    let cursor: string | undefined;
    let morePages = false;
    for (let page = 0; ; page++) {
      if (page === MAX_PAGES) {
        morePages = true;
        break;
      }
      const { payload } = await call(queryOccurrences, {
        id: SOURCE_ID,
        timeZone: TIME_ZONE,
        mode: "range",
        from: addDays(from, -1),
        to: addDays(to, 1),
        ...(cursor && { cursor }),
      });
      occurrences.push(...payload.past, ...Object.values(payload.upcoming).flat());
      if (!payload.pageInfo.hasNextPage || !payload.pageInfo.nextCursor) break;
      cursor = payload.pageInfo.nextCursor;
    }
    const ids = [...new Set(occurrences.map((o) => o.eventId))];
    const events = new Map<string, Event>();
    for (let i = 0; i < ids.length; i += IDS_PER_CALL) {
      const { payload } = await call(listItems, { id: SOURCE_ID, ids: ids.slice(i, i + IDS_PER_CALL).join(",") });
      for (const e of payload) events.set(e.id, e);
    }
    const catalog = ids.length
      ? (await call(listFilters, { id: SOURCE_ID, include: "eventType,location", timeZone: TIME_ZONE })).payload.catalog
      : { eventType: [], location: [] };
    return selectEvents(occurrences, events, catalog, { from, to, includeCancelled: args.includeCancelled, limit: args.limit, morePages });
  },
});
