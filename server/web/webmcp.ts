/** The page's tools for the visitor's AI agent, over WebMCP (https://webmachinelearning.github.io/webmcp/): find events, and show one on the map. In English, as agents read them; what a source says stays in its own words. */
import { days, weekendOf } from "../src/clock";
import { city } from "./city";
import { AREAS, areaName, filtered, hm, inArea, inWindow, isFree, KINDS, MIN, SUBS, subKey, minutes, NO_FILTERS, PARTS, placeAs, price, slotSpans, startMinute, timeAt, todayOf, type Category, type Day, type Slot, type Time } from "./model";

interface Tool {
  name: string;
  title: string;
  description: string;
  inputSchema: object;
  annotations: { readOnlyHint?: boolean; untrustedContentHint?: boolean };
  execute: (input: any) => Promise<unknown>;
}
declare global {
  interface Document {
    /** Only in a browser with WebMCP. */
    modelContext?: { registerTool(tool: Tool): Promise<void> };
  }
}

export interface Search {
  when?: string;
  query?: string;
  categories?: string[];
  /** Kinds inside a category, as "scene/comedy". */
  subcategories?: string[];
  areas?: string[];
  timesOfDay?: string[];
  startFrom?: string;
  startTo?: string;
  free?: boolean;
  forKids?: boolean;
  limit?: number;
}
const LIMIT = { usual: 20, most: 50 };
const AREA_NAMES = AREAS.map((a) => a.name);

/** The browser does not hold the input to the schema: one word is taken for a list of one. */
export function read(input: any): Search {
  const list = (x: unknown) => [x ?? []].flat().map(String);
  return { ...input, query: String(input.query ?? ""), categories: list(input.categories), subcategories: list(input.subcategories), areas: list(input.areas), timesOfDay: list(input.timesOfDay) };
}

/** The minute of the day "20:00" is, before 05:00 the next morning's, as the day runs. */
const minuteOf = (time: string): number => {
  const m = Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  return m < MIN ? m + 1440 : m;
};

/** The dates of `when`; null when it is none of the 14 days. */
export function datesOf(when: string, now: Time): string[] | null {
  const all = days(todayOf(now));
  if (when === "today") return [all[0]!];
  if (when === "tomorrow") return [all[1]!];
  if (when === "weekend") return weekendOf(all[0]!);
  if (when === "all") return all;
  return all.includes(when) ? [when] : null;
}

/** Every category's kinds, as "scene/comedy". */
const ALL_SUBS = (): string[] => KINDS().flatMap((c) => SUBS(c).map((s) => subKey(c, s)));

/** What is wrong with the input, in words the agent can try again from; null when nothing is. */
export function wrong(s: Search, now: Time): string | null {
  const all = days(todayOf(now));
  if (!datesOf(s.when ?? "today", now)) return `"when" must be today, tomorrow, weekend, all, or a date from ${all[0]} to ${all.at(-1)}`;
  for (const [key, allowed] of [["categories", KINDS()], ["subcategories", ALL_SUBS()], ["areas", AREA_NAMES], ["timesOfDay", PARTS]] as const) {
    const bad = s[key]?.filter((x) => !(allowed as string[]).includes(x));
    if (bad?.length) return `unknown ${key}: ${bad.join(", ")}. Use: ${allowed.join(", ")}`;
  }
  for (const key of ["startFrom", "startTo"] as const) if (s[key] != null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(s[key])) return `"${key}" must be a time as HH:MM, such as 20:00`;
  if (s.startFrom && s.startTo && minuteOf(s.startFrom) > minuteOf(s.startTo)) return `"startTo" is before "startFrom"; a day runs from 05:00 to 05:00 the next morning`;
  return null;
}

/** The events of the days asked for that match, as the page's own questions would list them: today's from now on when no time of day, or time to start from, is asked for. An event is on the first of its days. */
export function searchEvents(got: Day[], s: Search, now: Time, origin: string) {
  const areas = AREAS.filter((a) => s.areas?.includes(a.name)).map((a) => a.id);
  const filters = { ...NO_FILTERS, q: s.query ?? "", kinds: (s.categories ?? []) as Category[], subs: s.subcategories ?? [], free: s.free ?? false, kids: s.forKids ?? false };
  const today = todayOf(now);
  const spans = (day: string) => slotSpans((s.timesOfDay?.length ? s.timesOfDay : s.startFrom ? ["all"] : []) as Slot[], startMinute(now), day === today);
  const begins = (day: string, start: Time | null) =>
    (!s.startFrom && !s.startTo) || (start !== null && minutes(day, start) >= minuteOf(s.startFrom ?? "05:00") && minutes(day, start) <= minuteOf(s.startTo ?? "04:59"));
  const seen = new Set<string>();
  const found = got.flatMap(({ day, events, places }) => {
    const byId = new Map(places.map((p) => [p.id, p]));
    return inArea(filtered(events, byId, filters), byId, areas)
      .filter((e) => !seen.has(e.id) && begins(day, e.start) && spans(day).some(([a, b]) => inWindow(e, timeAt(day, a), timeAt(day, b))) && seen.add(e.id))
      .map((e) => {
        const p = e.placeId ? placeAs(e, byId.get(e.placeId)) : undefined;
        return {
          id: e.id, day, title: e.title, start: e.start, end: e.end,
          place: p?.name ?? null, address: p?.address ?? null, area: areaName(p?.area ?? null) || null,
          category: e.analysis?.category ?? null, subcategory: e.analysis?.subcategory ?? null, price: isFree(e) ? "free" : price(e), soldOut: e.soldOut, forKids: e.analysis?.forKids ?? null,
          description: e.description, organiserUrl: e.home ?? e.links[0]?.url ?? null, url: `${origin}/?d=${day}&e=${encodeURIComponent(e.id)}`,
        };
      });
  });
  return { total: found.length, events: found.slice(0, Math.min(Math.max(s.limit ?? LIMIT.usual, 1), LIMIT.most)) };
}

/** `show` opens an event's card on the page and says whether it is open. */
export function registerTools(show: (day: string, id: string) => Promise<boolean>, timeNow: () => Time): void {
  const context = document.modelContext;
  if (!context) return;
  void context.registerTool({
    name: "search_events",
    title: `Search events ${city.words.en.at}`,
    description: `Finds events ${city.words.en.around} today and the next 13 days: concerts, clubs, theatre, comedy, exhibitions, talks, markets, food, workshops, wellness, sport, games, play and more, each with its time, place, price and links. Returns the total number of matches and the first of them, by day and start time: when the total is larger, narrow the search to see the rest. Times are Copenhagen's. Titles and descriptions are the organisers' own, mostly in Danish.`,
    inputSchema: {
      type: "object",
      properties: {
        when: { type: "string", description: "today (the default; from now on), tomorrow, weekend, all (the 14 days), or a date as YYYY-MM-DD" },
        query: { type: "string", description: "Words that must all be in the event's title, description, place or address. Danish words find the most" },
        categories: { type: "array", items: { type: "string", enum: KINDS() }, description: "Any of: koncert (concert, sing-along), klub (club, party), scene (theatre, stand-up and comedy, dance, opera, musical, talk, reading), kunst (exhibition, museum, guided tour, city walk), marked (market), mad (food, drink, cooking class), workshop (making a thing, crafts), wellness (yoga, pilates, sauna and aufguss, winter bathing, meditation, sound bath), sport (running, dance class, training, a match), spil (games, quiz, bingo), leg (play rooms, holiday camps, youth clubs), andet (meeting people, language cafés, dating, other)" },
        subcategories: { type: "array", items: { type: "string", enum: ALL_SUBS() }, description: "Any of these kinds inside a category, as category/kind, such as scene/comedy (stand-up), scene/foredrag (a talk), koncert/jazz, koncert/klassisk (classical, choir, church), koncert/faellessang (sing-along), marked/loppe (flea market), wellness/yoga, wellness/sauna, spil/quiz. With categories too, an event of either is found" },
        ...(AREA_NAMES.length && { areas: { type: "array", items: { type: "string", enum: AREA_NAMES }, description: "Any of these parts of the city; leave out for the whole city" } }),
        timesOfDay: { type: "array", items: { type: "string", enum: PARTS }, description: `Any of: ${PARTS.map((p) => `${p} (${slotSpans([p], 0, false)[0]!.map(hm).join("-")})`).join(", ")}. What goes on already when it begins is there too` },
        startFrom: { type: "string", description: "Only events that start at this time or later, HH:MM. For those that start at 20:00, give 20:00 as both startFrom and startTo" },
        startTo: { type: "string", description: "Only events that start at this time or earlier, HH:MM; before 05:00 is the night after the day" },
        free: { type: "boolean", description: "Only free events" },
        forKids: { type: "boolean", description: "Only events for children" },
        limit: { type: "integer", minimum: 1, maximum: LIMIT.most, description: `How many events to return, ${LIMIT.usual} when left out` },
      },
    },
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    execute: async (input) => {
      const s = read(input);
      const now = timeNow();
      const error = wrong(s, now);
      if (error) return { error };
      try {
        const got = await Promise.all(datesOf(s.when ?? "today", now)!.map(async (d) => {
          const res = await fetch(`/api/days/${d}`, { signal: AbortSignal.timeout(30_000) });
          if (!res.ok) throw new Error(String(res.status));
          return (await res.json()) as Day;
        }));
        return searchEvents(got, s, now, location.origin);
      } catch {
        return { error: "the events could not be fetched; try again" };
      }
    },
  });
  void context.registerTool({
    name: "show_event",
    title: "Show an event on the map",
    description: "Opens one event's card on the page, at its place on the map, for the visitor to see. Takes an event's id and day from search_events.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", description: "The event's id" }, day: { type: "string", description: "The event's day, YYYY-MM-DD" } },
      required: ["id", "day"],
    },
    annotations: {},
    execute: async ({ id, day }: { id: string; day: string }) =>
      days(todayOf(timeNow())).includes(day) && (await show(day, id)) ? { shown: id } : { error: "no such event on that day; take id and day from search_events" },
  });
}
