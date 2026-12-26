// Pure helpers that turn the Elfsight calendar's occurrences and events into the command's rows.

/** The Elfsight widget on FFI's calendar page, and the event source it reads (its boot settings' `source`). */
export const WIDGET_ID = "1b3db30a-4ca4-451e-84e7-e9fecf506d42";
export const SOURCE_ID = "bfed496d-5874-43ac-9aa9-862260f8bda7";
export const CALENDAR_URL = "https://www.kobenhavnsstift.dk/ffi/calendar";
export const TIME_ZONE = "Europe/Copenhagen";
export const ORGANISER = "Folkekirken for Internationals";

export type When = { date: string; time?: string | null; type?: string };
export type Occurrence = { eventId: string; start: When; end?: When | null; timeZone?: string | null };
export type Event = {
  id: string;
  name: string;
  description?: string | null;
  isHidden?: boolean;
  isAllDay?: boolean;
  eventTypeIds?: string[] | null;
  locationIds?: string[] | null;
};
export type Named = { id: string; name: string; address?: string | null };
export type Catalog = { eventType: Named[]; location: Named[] };

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  endTime: string | null;
  venue: string;
  address: string | null;
  area: "kbh";
  types: string[];
  priceDKK: null;
  free: true | null;
  priceText: null;
  soldOut: true | null;
  cancelled: boolean;
  description: string | null;
  url: string;
  ticketUrl: string | null;
};

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** The date `days` after (or before) an ISO date. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const wall = (instant: number, zone: string): string =>
  new Date(instant).toLocaleString("sv-SE", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });

/**
 * A start the calendar gives as a clock in the event's own time zone (`Africa/Ceuta`, `Europe/Madrid`: whatever the
 * calendar's editor picked), as Copenhagen's date and clock. The API gives the event's clock whatever time zone it
 * is asked for. No clock: the date as given. An unknown zone counts as Copenhagen's.
 */
export function inCopenhagen(when: When, zone: string | null | undefined): { date: string; time: string | null } {
  const m = /^(\d{2}):(\d{2})/.exec(when.time ?? "");
  if (!m) return { date: when.date, time: null };
  let from = zone || TIME_ZONE;
  try {
    wall(0, from);
  } catch {
    from = TIME_ZONE;
  }
  const [y, mo, d] = when.date.split("-").map(Number) as [number, number, number];
  const asUtc = Date.UTC(y, mo - 1, d, Number(m[1]), Number(m[2]));
  const offsetAt = (t: number) => Date.parse(`${wall(t, from).replace(" ", "T")}:00Z`) - t;
  const instant = asUtc - offsetAt(asUtc - offsetAt(asUtc));
  const [date, time] = wall(instant, TIME_ZONE).split(" ") as [string, string];
  return { date, time };
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) => {
    if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? all;
    const n = e[1]!.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all;
  });

/** The event's HTML text as plain lines: tags dropped, entities decoded, one line per block or `<br>`. */
export function plainText(html: string | null | undefined): string | null {
  if (!html) return null;
  const text = decode(html.replace(/<br\s*\/?>|<\/(?:div|p|li|h\d)>/gi, "\n").replace(/<[^>]*>/g, ""))
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
  return text || null;
}

const TICKETS = /(?:^|\.)(?:eventbrite\.[a-z.]+|billetto\.[a-z]+|ticketmaster\.[a-z]+|place2book\.com|forms\.churchdesk\.com)$/i;

/** The links of the event's text, Outlook's safelinks unwrapped. */
export function links(html: string | null | undefined): string[] {
  return [...(html ?? "").matchAll(/href="([^"]+)"/gi)].flatMap((m) => {
    try {
      const url = new URL(decode(m[1]!));
      const inner = /safelinks\.protection\.outlook\.com$/i.test(url.hostname) ? url.searchParams.get("url") : null;
      return [inner ? new URL(inner).href : url.href];
    } catch {
      return [];
    }
  });
}

/** The first link of the text to a ticket or sign-up page. */
export function ticketLink(html: string | null | undefined): string | null {
  return links(html).find((l) => TICKETS.test(new URL(l).hostname)) ?? null;
}

/** "Free entrance", "admission is free": true; null when the text says nothing of a price. */
export function freeOf(text: string | null): true | null {
  return text && /\bfree (?:entrance|entry|admission|of charge)\b|\b(?:entrance|entry|admission) (?:is )?free\b|\bgratis\b/i.test(text) ? true : null;
}

const CANCELLED = /(?<!\p{L})(?:cancell?ed|aflyst)(?!\p{L})/iu;
const SOLD_OUT = /(?<!\p{L})(?:sold out|udsolgt)(?!\p{L})/iu;
/** "Playroom - CANCELLED", "Thanksgiving Dinner - Sold Out": the title without the mark. */
export function titleOf(name: string): string {
  return name.replace(/\s*[-–—:|(]\s*(?:cancell?ed|aflyst|sold out|udsolgt)\s*\)?\s*$/iu, "").trim() || name.trim();
}

/** A place's address, unless it is none: Amager Strand's is a pair of coordinates. */
const addressOf = (place: Named | undefined): string | null => {
  const a = place?.address?.trim();
  return a && !/°/.test(a) ? a : null;
};

/**
 * When an occurrence starts and ends in Copenhagen. An all-day one (its start's type "date", or an all-day event) has
 * no clock and keeps the date it is given: a day is the same day in every time zone.
 */
export function startOf(o: Occurrence, e: Event | undefined): { start: { date: string; time: string | null }; end: { date: string; time: string | null } | null } {
  if (o.start.type === "date" || e?.isAllDay) return { start: { date: o.start.date, time: null }, end: null };
  return { start: inCopenhagen(o.start, o.timeZone), end: o.end ? inCopenhagen(o.end, o.timeZone) : null };
}

/** One occurrence as a row; null when its event did not come back or has no name. */
export function toRow(o: Occurrence, events: ReadonlyMap<string, Event>, catalog: Catalog): Row | null | "hidden" {
  const e = events.get(o.eventId);
  if (!e || !e.name.trim()) return null;
  if (e.isHidden) return "hidden";
  const { start, end } = startOf(o, e);
  const place = catalog.location.find((l) => l.id === e.locationIds?.[0]);
  const types = (e.eventTypeIds ?? []).flatMap((id) => catalog.eventType.find((t) => t.id === id)?.name ?? []);
  const description = plainText(e.description);
  return {
    id: `${o.eventId}:${start.date}:${(start.time ?? "").replace(":", "")}`,
    title: titleOf(e.name),
    date: start.date,
    time: start.time,
    endTime: end && end.date === start.date && end.time !== start.time ? end.time : null,
    venue: place?.name.trim() || ORGANISER,
    address: addressOf(place),
    area: "kbh",
    types,
    priceDKK: null,
    free: freeOf(description),
    priceText: null,
    soldOut: SOLD_OUT.test(e.name) ? true : null,
    cancelled: CANCELLED.test(e.name),
    description,
    url: `${CALENDAR_URL}#calendar-${WIDGET_ID}-event-${o.eventId}`,
    ticketUrl: ticketLink(e.description),
  };
}

export type Selection = { from: string; to: string; includeCancelled: boolean; limit: number; morePages: boolean };

export function selectEvents(occurrences: readonly Occurrence[], events: ReadonlyMap<string, Event>, catalog: Catalog, sel: Selection) {
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const o of occurrences) {
    // The query asks for a day more on each side: what falls outside the asked dates is no part of the answer, readable or not.
    const { date } = startOf(o, events.get(o.eventId)).start;
    if (date < sel.from || date > sel.to) continue;
    const row = toRow(o, events, catalog);
    if (row === "hidden") continue;
    if (!row) {
      unreadable++;
      continue;
    }
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (row.cancelled && !sel.includeCancelled) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return {
    source: `${ORGANISER} (kobenhavnsstift.dk/ffi)`,
    total: rows.length,
    complete: unreadable === 0 && !sel.morePages && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
