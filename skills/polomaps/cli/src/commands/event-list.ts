import { z } from "zod";
import { citiesOf, CITY_HELP } from "../../../../cities";
import { defineCommand, inputFailure } from "../runtime/command";
import { Failure } from "../runtime/envelope";
import listEvents from "../operations/listEvents";
import showEvent from "../operations/showEvent";
import { fold, isRealDate, PATHS, rowsOf, timing, type Point, type Row } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

const row = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  date: z.string().min(1),
  time: z.string().nullable(),
  venue: z.string().nullable(),
  address: z.null(),
  point: z.object({ lat: z.number(), lng: z.number() }).nullable(),
  area: z.string().min(1),
  priceDKK: z.null(),
  free: z.null(),
  priceText: z.null(),
  soldOut: z.literal(true).nullable(),
  cancelled: z.boolean(),
  url: z.string().min(1),
  account: z.string().nullable(),
  ticketUrl: z.null(),
  categories: z.array(z.string()),
  description: z.string().nullable(),
});

export default defineCommand({
  name: "event list",
  summary:
    "What Polomaps lists in Copenhagen on a day or period, soonest first: events it picks from the Instagram feeds of the venues, restaurants, bars and cinemas in its city guide, each with date, start when known, venue and a link to its Instagram post; no prices, and no event over more than 3 days",
  args: z.object({
    from: isoDate.optional().describe("first date an event is on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date an event is on, YYYY-MM-DD (default: the same as --from)"),
    city: z.enum(citiesOf(PATHS)).default("kbh").describe(CITY_HELP),
    query: z.string().optional().describe("words that must all be in the title, the venue or the text (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also events whose title says they are cancelled"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return (default 40)"),
  }),
  uses: [listEvents, showEvent],
  output: z.object({ source: z.string(), events: z.array(row), total: z.number(), complete: z.boolean(), unreadable: z.number() }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const started = Date.now();
    const listing = await call(listEvents, { city: PATHS[args.city]! });

    const words = fold(args.query ?? "").split(/\s+/).filter(Boolean);
    const seen = new Set<string>();
    const found: { row: Row; slug: string; place: string }[] = [];
    let unreadable = 0;
    for (const e of listing.events) {
      const rows = rowsOf(e, null, args.city);
      if (!rows) {
        unreadable++;
        continue;
      }
      for (const row of rows) {
        if (row.date < from || row.date > to || (row.cancelled && !args.includeCancelled)) continue;
        if (!words.every((w) => fold(`${row.title} ${row.venue ?? ""} ${row.description ?? ""}`).includes(w))) continue;
        // one event from two posts
        const key = [row.date, row.time, fold(row.title), fold(row.venue ?? "")].join("\n");
        if (seen.has(key)) continue;
        seen.add(key);
        found.push({ row, slug: e.slug, place: `${e.account}\n${row.venue}` });
      }
    }
    found.sort((a, b) => `${a.row.date} ${a.row.time ?? "99:99"} ${a.row.title}`.localeCompare(`${b.row.date} ${b.row.time ?? "99:99"} ${b.row.title}`));
    const shown = found.slice(0, args.limit);

    // The list names the venue only: one event page per venue gives its point.
    const points = new Map<string, Point | null>();
    for (const { slug, place } of shown) {
      if (points.has(place) || Date.now() - started >= timing.maxMs) continue;
      await Bun.sleep(timing.pauseMs);
      try {
        points.set(place, (await call(showEvent, { slug })).point);
      } catch (e) {
        // A page that is gone (404 is Drift) costs its event the point. When the site stops answering the run fails, so
        // the map keeps the rows and points it has.
        if (!(e instanceof Failure) || e.kind !== "drift") throw e;
        points.set(place, null);
      }
    }

    return {
      source: "Polomaps (polomaps.com), from venues' Instagram posts",
      total: found.length,
      // The page drops today's events once they are over, and lists its later events without a start or a post.
      complete: from > now && unreadable === 0 && found.length <= args.limit && !listing.laterDates.some((d) => d <= to),
      unreadable,
      events: shown.map(({ row, place }) => ({ ...row, point: points.get(place) ?? null })),
    };
  },
});
