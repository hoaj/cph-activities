import { z } from "zod";
import { CITY_HELP, CITY_IDS } from "../../../../cities";
import { defineCommand, inputFailure } from "../runtime/command";
import getCourse from "../operations/getCourse";
import listSeats from "../operations/listSeats";
import searchCourses from "../operations/searchCourses";
import { categoryOf, dayOf, fold, grouped, isOneOff, isOnline, isRealDate, pathOf, toRow, zipcodesOf, type Card, type Row } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
/** A city's whole season is about 20 pages of the search. */
const MAX_PAGES = 30;

const row = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  category: z.string().nullable(),
  subCategory: z.string().nullable(),
  date: z.string().min(1),
  time: z.string().nullable(),
  endTime: z.string().nullable(),
  venue: z.string().nullable(),
  address: z.string().nullable(),
  area: z.string().min(1),
  priceDKK: z.number().nullable(),
  free: z.boolean().nullable(),
  priceText: z.string().nullable(),
  soldOut: z.literal(true).nullable(),
  cancelled: z.boolean(),
  url: z.string().min(1),
  ticketUrl: z.string().min(1),
  description: z.string().nullable(),
});

export default defineCommand({
  name: "event list",
  summary:
    "AOF's workshops, guided tours, city walks and talks that are held once, in Copenhagen or in another city with --city, on a day or period, soonest first: sign up and pay for that one time, with start, end, place, price, whether it is full, and the page to sign up on; never a course of several meetings, never online",
  args: z.object({
    from: isoDate.optional().describe("first date, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date, YYYY-MM-DD (default: the same as --from)"),
    query: z.string().optional().describe("words that must all be in the title, the category or the address (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also events whose title says they are cancelled (aflyst)"),
    city: z.enum(CITY_IDS).default("kbh").describe(CITY_HELP),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return; each is a request for its page (default 40)"),
  }),
  uses: [searchCourses, listSeats, getCourse],
  output: z.object({ events: z.array(row), total: z.number(), complete: z.boolean(), unreadable: z.number() }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const { facets } = await call(searchCourses, { page: 0 });
    const categories = facets.categories.list;
    const zipcodes = zipcodesOf(args.city, facets.zipcodes.list.map((z) => z.key));

    // the soonest start first, so the first course after the period is the end of it
    const courses: Card[] = [];
    let unreadable = 0;
    let whole = false;
    for (let page = 0; page < MAX_PAGES && !whole; page++) {
      const { cards, pageSize, totalCount } = await call(searchCourses, { page, zipcodes });
      for (const c of cards) {
        const day = dayOf(c.startDate);
        if (day && day > to) whole = true;
        if ((day && (day < from || day > to)) || (c.numberOfLessons && !isOneOff(c)) || isOnline(c.title, c.location)) continue;
        // no day, or not said how many times it meets
        if (!day || !isOneOff(c)) unreadable++;
        else courses.push(c);
      }
      whole ||= cards.length === 0 || (page + 1) * pageSize >= totalCount;
    }

    const words = fold(args.query ?? "").split(/\s+/).filter(Boolean);
    const found = grouped(courses)
      .filter(([c]) => { const { category, subCategory } = categoryOf(c!.url, categories); return words.every((w) => fold(`${c!.title} ${c!.location} ${category} ${subCategory}`).includes(w)); })
      .sort(([a], [b]) => `${dayOf(a!.startDate)} ${a!.fromTime}`.localeCompare(`${dayOf(b!.startDate)} ${b!.fromTime}`));
    const asked = found.slice(0, args.limit);
    const seats = asked.length ? await call(listSeats, { courses: asked.flat().map((c) => c.id).join(",") }) : [];
    const full = new Set(seats.filter((s) => s.availableSeats === 0 || s.showWaitList || s.showIsClosed).map((s) => String(s.umbracoId)));
    const rows: Row[] = [];
    for (const group of asked) {
      const path = pathOf(group[0]!.url);
      const course = path && (await call(getCourse, path));
      const r = toRow(group, dayOf(group[0]!.startDate)!, course, full, categories, args.city);
      if (r !== "elsewhere" && (args.includeCancelled || !r.cancelled)) rows.push(r);
    }
    return {
      source: "AOF (aof.dk)",
      total: found.length - (asked.length - rows.length),
      complete: from > now && whole && unreadable === 0 && found.length <= args.limit,
      unreadable,
      events: rows,
    };
  },
});
