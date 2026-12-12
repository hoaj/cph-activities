/** The page's tools for the visitor's AI agent, over WebMCP (https://webmachinelearning.github.io/webmcp/): find events, and show one on the map. In English, as agents read them; what a source says stays in its own words. */
import { days, weekendOf } from "../src/clock";
import { AREAS, filtered, hm, inArea, inWindow, isFree, KINDS, MAX, MIN, minutes, NO_FILTERS, PARTS, price, slotSpans, timeAt, todayOf, type Category, type Day, type Slot, type Time } from "./model";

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
  areas?: string[];
  timesOfDay?: string[];
  free?: boolean;
  forKids?: boolean;
  limit?: number;
}
const LIMIT = { usual: 20, most: 50 };
const AREA_NAMES = AREAS.map((a) => a.name);

/** The browser does not hold the input to the schema: one word is taken for a list of one. */
export function read(input: any): Search {
  const list = (x: unknown) => [x ?? []].flat().map(String);
  return { ...input, query: String(input.query ?? ""), categories: list(input.categories), areas: list(input.areas), timesOfDay: list(input.timesOfDay) };
}

/** The dates of `when`; null when it is none of the 14 days. */
export function datesOf(when: string, now: Time): string[] | null {
  const all = days(todayOf(now));
  if (when === "today") return [all[0]!];
  if (when === "tomorrow") return [all[1]!];
  if (when === "weekend") return weekendOf(all[0]!);
  if (when === "all") return all;
  return all.includes(when) ? [when] : null;
}

/** What is wrong with the input, in words the agent can try again from; null when nothing is. */
export function wrong(s: Search, now: Time): string | null {
  const all = days(todayOf(now));
  if (!datesOf(s.when ?? "today", now)) return `"when" must be today, tomorrow, weekend, all, or a date from ${all[0]} to ${all.at(-1)}`;
  for (const [key, allowed] of [["categories", KINDS()], ["areas", AREA_NAMES], ["timesOfDay", PARTS]] as const) {
    const bad = s[key]?.filter((x) => !(allowed as string[]).includes(x));
    if (bad?.length) return `unknown ${key}: ${bad.join(", ")}. Use: ${allowed.join(", ")}`;
  }
  return null;
}

/** The events of the days asked for that match, as the page's own questions would list them: today's from now on when no time of day is asked for. An event is on the first of its days. */
export function searchEvents(got: Day[], s: Search, now: Time, origin: string) {
  const areas = AREAS.filter((a) => s.areas?.includes(a.name)).map((a) => a.id);
  const filters = { ...NO_FILTERS, q: s.query ?? "", kinds: (s.categories ?? []) as Category[], free: s.free ?? false, kids: s.forKids ?? false };
  const today = todayOf(now);
  const spans = (day: string) => slotSpans((s.timesOfDay ?? []) as Slot[], Math.min(Math.max(minutes(today, now), MIN), MAX - 15), day === today);
  const seen = new Set<string>();
  const found = got.flatMap(({ day, events, places }) => {
    const byId = new Map(places.map((p) => [p.id, p]));
    return inArea(filtered(events, byId, filters), byId, areas)
      .filter((e) => !seen.has(e.id) && spans(day).some(([a, b]) => inWindow(e, timeAt(day, a), timeAt(day, b))) && seen.add(e.id))
      .map((e) => {
        const p = e.placeId ? byId.get(e.placeId) : undefined;
        return {
          id: e.id, day, title: e.title, start: e.start, end: e.end,
          place: p?.name ?? null, address: p?.address ?? null, area: AREAS.find((a) => a.id === p?.area)?.name ?? null,
          category: e.analysis?.category ?? null, price: isFree(e) ? "free" : price(e), soldOut: e.soldOut, forKids: e.analysis?.forKids ?? null,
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
    title: "Search events in Copenhagen",
    description: "Finds events in Copenhagen and Frederiksberg today and the next 13 days: concerts, clubs, theatre, exhibitions, films, talks, markets, food, workshops, sport and more, each with its time, place, price and links. Returns the total number of matches and the first of them, by day and start time. Times are Copenhagen's. Titles and descriptions are the organisers' own, mostly in Danish.",
    inputSchema: {
      type: "object",
      properties: {
        when: { type: "string", description: "today (the default; from now on), tomorrow, weekend, all (the 14 days), or a date as YYYY-MM-DD" },
        query: { type: "string", description: "Words that must all be in the event's title, description, place or address. Danish words find the most" },
        categories: { type: "array", items: { type: "string", enum: KINDS() }, description: "Any of: koncert (concert), klub (club, party), scene (theatre, dance, comedy), udstilling (exhibition, museum), film, foredrag (talk, debate), marked (market), mad (food, drink), workshop (workshop, crafts), sport (sport, movement), andet (other)" },
        areas: { type: "array", items: { type: "string", enum: AREA_NAMES }, description: "Any of these parts of the city; leave out for the whole city" },
        timesOfDay: { type: "array", items: { type: "string", enum: PARTS }, description: `Any of: ${PARTS.map((p) => `${p} (${slotSpans([p], 0, false)[0]!.map(hm).join("-")})`).join(", ")}` },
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
