import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import searchEvents from "../operations/searchEvents";
import { areaOf, dayBoundary } from "../lib/area";
import { areaAt } from "../lib/kbh-boundary";
import { whenOf } from "../lib/days";
import { pointOf } from "../lib/point";
import { groupSlots } from "../lib/slots";

const CPH_CENTER = "55.6761,12.5683"; // Rådhuspladsen
// Algolia serves at most 1000 hits per query, and up to 1000 per page: one request reads them all.
const PAGE_SIZE = 1000;
const MAX_PAGES = 1;
const PLACEHOLDER_AFTER_S = 3 * 365 * 24 * 3600; // listings dated years ahead are memberships and tests, not events
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

/** Organizers put their own address in the text: it is left out of the answer. */
const EMAIL = /[\p{L}\p{N}._+-]{1,64}@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;

const orNull = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null);

export default defineCommand({
  name: "event search",
  summary: "Events on Billetto around Copenhagen, or around another place in Denmark with --near (small venues, culture houses, clubs, talks, workshops), soonest first, with a link to each event's page to buy tickets. An event sold as many short time slots on one day is one row: `startsAt` the first slot, `endsAt` the last, `times` every slot's start (HH:MM) and `slots` their count. `days` lists the days an event is on (null: only a period is known); an event of several days is given on its first day in the search, `timeMayDiffer` says the time is another day's, and `endsAt` is null unless that is known",
  args: z.object({
    query: z.string().default("").describe("words to search for (default: everything)"),
    from: isoDate.optional().describe("first date, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date, YYYY-MM-DD (default: no limit)"),
    category: z.string().optional().describe("Billetto category or subcategory, as printed in `category`/`subcategory` (e.g. music, rock, science)"),
    free: z.boolean().default(false).describe("only free events (price 0)"),
    near: z.string().regex(/^-?\d{1,2}(?:\.\d+)?,-?\d{1,3}(?:\.\d+)?$/, "use <lat>,<lng>, e.g. 55.06,10.61").optional().describe("search around this point, <lat>,<lng>, instead of Copenhagen's centre; the answer is then everything within --radius-km, as with --include-outside"),
    includeOutside: z.boolean().default(false).describe("also events whose postcode is outside Copenhagen (Københavns and Frederiksberg Kommune), e.g. Gentofte, Hvidovre, Tårnby …"),
    radiusKm: z.coerce.number().min(1).max(50).default(10).describe("search radius around the city centre, or --near, in km (default 10)"),
    fullText: z.boolean().default(false).describe("also each event's whole text as `text` (often over 1,000 characters; `description` is its first line, cut short); e-mail addresses in it are replaced by [e-mail]"),
    limit: z.coerce.number().int().min(1).max(500).default(50).describe("most events to return (default 50)"),
  }),
  uses: [searchEvents],
  run: async (args, { call }) => {
    const from = args.from ?? today();
    if (args.to && args.to < from) inputFailure("--to is before --from.");
    const fromStart = dayBoundary(from, false);
    const range = [`end_time >= ${fromStart}`];
    if (args.to) range.push(`start_time < ${dayBoundary(args.to, true)}`);
    const latest = Math.floor(Date.now() / 1000) + PLACEHOLDER_AFTER_S;
    const wanted = args.category?.toLowerCase();

    // Algolia ranks by relevance, so read every hit it serves, then sort by time.
    const matches: Array<{ title: string; venue: string | null; startsAt: string | null; endsAt: string | null; ongoing: boolean; soldOut: boolean } & Record<string, unknown>> = [];
    let complete = false;
    for (let page = 0; page < MAX_PAGES; page++) {
      const r = await call(searchEvents, {
        query: args.query,
        hitsPerPage: PAGE_SIZE,
        page,
        aroundLatLng: args.near ?? CPH_CENTER,
        aroundRadius: Math.round(args.radiusKm * 1000),
        filters: range.join(" AND "),
      });
      for (const h of r.hits) {
        if (h.start_time != null && h.start_time > latest) continue;
        const postcode = h.postal_code == null || h.postal_code === "" ? null : String(h.postal_code);
        // The event's coordinates against the municipality's boundaries; the postcode decides
        // only when there are none, or when they fall in the 300 m band along the border.
        const point = pointOf(h._geoloc);
        const fromPlace = point ? areaAt(point.lng, point.lat) : "unknown";
        const area = fromPlace !== "unknown" ? fromPlace : areaOf(postcode);
        const free = h.price == null ? null : h.price === 0;
        if (!args.includeOutside && !args.near && area === "outside") continue;
        if (args.free && free !== true) continue;
        if (wanted && h.category?.toLowerCase() !== wanted && h.subcategory?.toLowerCase() !== wanted) continue;
        const when = whenOf(h, from, args.to, fromStart);
        if (!when) continue;
        matches.push({
          ongoing: when.ongoing,
          id: String(h.id),
          title: h.name.trim(),
          description: orNull(h.short_description),
          startsAt: when.startsAt,
          endsAt: when.endsAt,
          days: when.days,
          timeMayDiffer: when.timeMayDiffer,
          venue: orNull(h.venue_name),
          address: orNull(h.location),
          city: orNull(h.city),
          postcode,
          area,
          price: h.price ?? null,
          priceRange: orNull(h.price_range),
          currency: orNull(h.currency),
          free,
          category: orNull(h.category),
          subcategory: orNull(h.subcategory),
          onSale: h.on_sale ?? null,
          soldOut: h.event_availability === "sold_out" || h.on_sale === false,
          point,
          ...(args.fullText ? { text: orNull(h.description?.replace(EMAIL, "[e-mail]")) } : {}),
          url: h.url,
        });
      }
      if (page + 1 >= r.nbPages) {
        complete = true;
        break;
      }
    }
    // Events that start in the range come first, soonest first; ones already running (season
    // passes, courses, exhibitions that began before --from) follow.
    // Slots of one event (same title, venue and day) are grouped first, so `limit` and `total` count events.
    const events = groupSlots(matches);
    events.sort((a, b) => Number(a.ongoing) - Number(b.ongoing) || (a.startsAt ?? "9999").localeCompare(b.startsAt ?? "9999"));
    // complete is false when there were more result pages than this command reads.
    return { total: events.length, complete, events: events.slice(0, args.limit) };
  },
});
