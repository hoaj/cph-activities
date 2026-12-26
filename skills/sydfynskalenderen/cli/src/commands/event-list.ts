import { z } from "zod";
import { citiesOf } from "../../../../cities";
import { defineCommand, inputFailure } from "../runtime/command";
import listEvents from "../operations/listEvents";
import { copenhagen, COVERED, isIn, isRealDate, toRow } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const text = z.string().min(1).nullable();

const row = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  category: text,
  date: z.string().min(1),
  time: z.string().min(1),
  endTime: text,
  venue: text,
  address: text,
  area: z.string().min(1),
  priceMinDKK: z.number().nullable(),
  priceMaxDKK: z.number().nullable(),
  free: z.boolean().nullable(),
  priceText: text,
  soldOut: z.literal(true).nullable(),
  cancelled: z.boolean(),
  url: z.string().min(1),
  link: text,
  description: text,
});

export default defineCommand({
  name: "event list",
  summary:
    "What local organisers in and around Svendborg have entered in Sydfynskalenderen for a day or period in the next ten days or so, soonest first: concerts, talks, sport, workshops, family events, markets and meet-ups, each with its start, place, price, text and link. No exhibitions",
  args: z.object({
    from: isoDate.optional().describe("first date, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date, YYYY-MM-DD (default: the same as --from)"),
    city: z.enum(citiesOf(COVERED)).default("svendborg").describe("the city, by its word in <city>.hvaskerder.dk (default svendborg: Svendborg Kommune)"),
    includeCancelled: z.boolean().default(false).describe("also events the site marks as cancelled"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return (default 40)"),
  }),
  uses: [listEvents],
  output: z.object({ source: z.string().min(1), events: z.array(row), total: z.number(), complete: z.boolean(), lastDay: z.string().nullable() }),
  run: async (args, { call }) => {
    const today = copenhagen(new Date().toISOString()).date;
    const from = args.from ?? today;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const { daily } = (await call(listEvents, {})).page.props.events;
    // the last day the page has events for: it may hold more of them than the page shows
    const lastDay = daily.map((e) => copenhagen(e.startDate).date).sort().at(-1) ?? null;
    const found = daily
      .filter((e) => isIn(args.city, e))
      .map((e) => toRow(e, args.city))
      .filter((r) => r.date >= from && r.date <= to && (args.includeCancelled || !r.cancelled))
      .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
    return {
      source: "Sydfynskalenderen (sydfynskalenderen.dk)",
      total: found.length,
      // the page drops today's events once they have begun; how far it goes is `lastDay`, not this
      complete: from > today && lastDay !== null && found.length <= args.limit,
      lastDay,
      events: found.slice(0, args.limit),
    };
  },
});
