import { z } from "zod";
import { CITY_HELP, CITY_IDS } from "../../../../cities";
import { defineCommand, inputFailure } from "../runtime/command";
import { Failure } from "../runtime/envelope";
import { driftFingerprint } from "../runtime/fingerprint";
import listEvents from "../operations/listEvents";
import site from "../site";
import { parseTimes, parseWhen } from "../lib/when";
import { firstPageAtOrAfter } from "../lib/paging";
import { isForKids } from "../lib/kids";
import { AREAS } from "../lib/areas";

const PAGE_SIZE = 12;
const MAX_REQUESTS = 30; // probes and pages together
// A day is up to about 100 pages, ordered by end date (then by start date, the latest first): what happens on it comes
// first, then what ends the next day, and so on through hundreds of ongoing rows. --all reads what ends by the next day.
const MAX_REQUESTS_ALL = 120;
const nextDay = (iso: string) => new Date(Date.parse(iso + "T12:00:00Z") + 86400_000).toISOString().slice(0, 10);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD");
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "use HH:MM");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
const kn = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)} ${iso.slice(0, 4)}`;

/** The site no longer has the city's area by this name: it would answer with all of Denmark. */
const noArea = (area: string) =>
  new Failure("drift", `${listEvents.name}: KultuNaut has no area "${area}" any more.`, {
    fingerprint: driftFingerprint(site, listEvents.name, "html", "areas[]", "no_area"),
    diff: [{ path: "areas[]", code: "no_area", expected: area }],
  });

export default defineCommand({
  name: "event list",
  summary: "Everything on in Copenhagen (Københavns and Frederiksberg Kommune), or in another city with --city, on a day or period from KultuNaut, the broadest calendar, with a link to each event's page; `times` holds every showing that day; no prices (`event show --url <url>` reads one event's)",
  args: z.object({
    from: isoDate.optional().describe("first date, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date, YYYY-MM-DD (default: --from)"),
    city: z.enum(CITY_IDS).default("kbh").describe(CITY_HELP),
    genre: z.string().optional().describe("one genre from `genre list` (any case), e.g. musik, jazz, teater"),
    fromTime: clock.optional().describe("earliest start time, HH:MM; events with no start time are left out"),
    toTime: clock.optional().describe("latest start time, HH:MM; events with no start time are left out"),
    excludeKids: z.boolean().default(false).describe("leave out events KultuNaut tags for children (For børn, Børneteater, Baby/Barsel, Familiefilm, … Børn)"),
    includeOngoing: z.boolean().default(false).describe("also exhibitions and courses that started before --from"),
    all: z.boolean().default(false).describe("every event of one day, whatever --limit says: 20 to 50 requests, so only when the whole day is needed. Leaves out what lasts three days or more. `complete` is false when the list did not go on as expected, and rows may then be missing"),
    limit: z.coerce.number().int().min(1).max(200).default(40).describe("most events to return (default 40)"),
  }),
  uses: [listEvents],
  run: async (args, { call, note }) => {
    const from = args.from ?? today();
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    if (args.fromTime && args.toTime && args.toTime < args.fromTime) inputFailure("--to-time is before --from-time.");
    if (args.all && (to !== from || args.includeOngoing || args.fromTime !== undefined || args.toTime !== undefined)) inputFailure("--all reads one whole day: leave out --to, --include-ongoing, --from-time and --to-time.");
    const timed = args.fromTime !== undefined || args.toTime !== undefined;
    let requests = 0;
    const base = { Area: AREAS[args.city], ArrStartdato: kn(from), ArrSlutdato: kn(to) };

    let genre: string | undefined;
    const events: Record<string, unknown>[] = [];
    let complete = false;
    if (args.genre !== undefined) {
      // The genre select is on the page only without a Genre filter: read the names from an unfiltered page.
      const known = (await call(listEvents, { ...base, startnr: "1" })).genres.filter((g) => g.trim() !== "");
      genre = known.find((g) => g.toLowerCase() === args.genre!.toLowerCase());
      if (!genre) inputFailure(`Unknown --genre "${args.genre}". Genres: ${known.join(", ")}.`);
    }
    const fetchPage = async (page: number) => {
      requests++;
      const r = await call(listEvents, { ...base, ...(genre ? { Genre: genre } : {}), startnr: String(page * PAGE_SIZE + 1) });
      if (r.areas.length && !r.areas.includes(base.Area)) throw noArea(base.Area);
      return r;
    };
    // The day is in start-time order and can hold 600+ rows: for a late --from-time on one day, search for
    // the page the time falls on instead of paging from the morning.
    let startPage = 0;
    let cache = new Map<number, Awaited<ReturnType<typeof fetchPage>>>();
    if (args.fromTime && from === to && !args.includeOngoing) {
      const found = await firstPageAtOrAfter(async (page) => {
        const r = await fetchPage(page);
        const times = r.events.map((e) => {
          const w = parseWhen(e.when, e.venue);
          return w.multiDay ? null : w.startTime;
        });
        return { ...r, times, full: r.events.length >= PAGE_SIZE };
      }, args.fromTime);
      startPage = found.page;
      cache = found.cache;
    }
    const maxRequests = args.all ? MAX_REQUESTS_ALL : MAX_REQUESTS;
    const seen = new Set<string>();
    const lastEnd = args.all ? nextDay(from) : "";
    let sofar = "";
    let inOrder = true;
    for (let page = startPage; requests < maxRequests || cache.has(page); page++) {
      const r = cache.get(page) ?? (await fetchPage(page));
      let beyond = args.all && r.events.length > 0;
      const ends: string[] = [];
      for (const e of r.events) {
        const w = parseWhen(e.when, e.venue);
        const ongoing = w.multiDay && w.startDate !== null && w.startDate < from;
        if (args.all) {
          if (w.endDate === null || w.endDate <= lastEnd) beyond = false;
          if (w.endDate !== null) {
            ends.push(w.endDate);
            if (w.endDate > lastEnd) continue;
          }
          if (seen.has(e.id)) continue;
          seen.add(e.id);
        }
        if (ongoing && !args.includeOngoing) continue;
        if (args.excludeKids && isForKids(e.genre)) continue;
        if (timed) {
          if (!w.startTime) continue;
          if (args.fromTime && w.startTime < args.fromTime) continue;
          if (args.toTime && w.startTime > args.toTime) continue;
        }
        events.push({
          id: e.id,
          title: e.title,
          description: e.description,
          genre: e.genre,
          when: e.when,
          date: w.startDate,
          endDate: w.endDate,
          time: w.startTime,
          endTime: w.endTime,
          times: parseTimes(e.when, e.venue),
          venue: e.venue,
          area: args.city,
          ongoing,
          url: new URL(e.url, site.origin).toString(),
        });
      }
      const lastRow = ends.at(-1);
      // the page's median: one row whose text holds another date says nothing of the list's order
      const middle = ends.sort()[ends.length >> 1];
      if (middle !== undefined) {
        inOrder &&= middle >= sofar;
        sofar = middle;
      }
      if (beyond) {
        complete = inOrder;
        break;
      }
      if (r.events.length < PAGE_SIZE) {
        // a whole day's list always goes on to its ongoing rows: one that stops before them was cut short. In a
        // small town both fit on the last page, which then ends with an ongoing row.
        complete = !args.all || genre !== undefined || (inOrder && lastRow !== undefined && lastRow > lastEnd);
        break;
      }
      if (!args.all && events.length >= args.limit) break;
    }
    note(`${requests} requests`);
    // KultuNaut orders a day by end date, so its timed rows come in more than one run: sort by
    // date and time (no time last) before cutting to --limit.
    const key = (e: Record<string, unknown>) => `${e.date ?? "9999-99-99"} ${e.time ?? "99:99"}`;
    events.sort((a, b) => key(a).localeCompare(key(b)));
    return { total: events.length, complete, events: args.all ? events : events.slice(0, args.limit) };
  },
});
