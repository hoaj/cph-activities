// Pure helpers that read Polomaps' events page of a city and turn an event of it into the command's row. Polomaps
// picks events from venues' Instagram feeds; each row links to that post, never to polomaps.com.
import { z } from "zod";
import type { CityId } from "../../../../cities";

/** Each city's name in its events page's address. Polomaps has Aarhus and cities abroad too, not Svendborg. */
export const PATHS: Partial<Record<CityId, string>> = { kbh: "copenhagen" };

/** The pause between two event pages, and how long after its start a run still asks for a new one (the website's collector gives a run 120 s). Tests change both. */
export const timing = { pauseMs: 250, maxMs: 60_000 };
/** An event over more days than this is left out: Polomaps gives a play's run as one long period and not its days off. */
export const MAX_DAYS = 3;
/** The start Polomaps writes when the post names none: a shop's pickup day and a dinner "on the 24th" are both at 19:00. */
const GUESSED = "19:00";

type Text = string | null | undefined;
const text = z.string().nullish();

/** An event as the page's list holds it: only the fields the command reads. */
export const entry = z.object({
  id: z.string().min(1),
  slug: z.string().min(1),
  title: text,
  description: text,
  date: text /* 2026-12-31 */,
  endDate: text /* the last day of an event over several */,
  startTime: text /* 20:00 */,
  location: z.object({ name: text }).nullish(),
  categories: z.array(z.string()).nullish(),
  sourceUrl: text /* the Instagram post */,
  account: text /* the Instagram account that posted it */,
});
export type Entry = z.infer<typeof entry>;

/** What the page holds: its first 80 events whole, soonest first, and the dates of those after them, which it lists without start or post. */
export type Listing = { events: Entry[]; laterDates: string[] };
export type Point = { lat: number; lng: number };

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  venue: string | null;
  address: null;
  point: Point | null;
  area: CityId;
  priceDKK: null;
  free: null;
  priceText: null;
  soldOut: true | null;
  cancelled: boolean;
  url: string;
  account: string | null;
  ticketUrl: null;
  categories: string[];
  description: string | null;
};

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/**
 * The text the page's `self.__next_f.push([1, "…"])` scripts carry, joined: the data (React Server Components) the
 * page was rendered from. Other scripts give nothing.
 */
export function flightOf(scripts: readonly string[]): string {
  let out = "";
  for (const script of scripts) {
    const m = /^\s*self\.__next_f\.push\((\[[\s\S]*\])\)\s*;?\s*$/.exec(script);
    if (!m) continue;
    try {
      const chunk = JSON.parse(m[1]!) as unknown[];
      if (chunk[0] === 1 && typeof chunk[1] === "string") out += chunk[1];
    } catch {
      // a script that only looks like one: not the data
    }
  }
  return out;
}

/**
 * A text as the data writes it: a long one is a chunk of its own (`54:T<its bytes in hex>,<text>`) that the listing
 * names ("$54"), a missing one is "$undefined", and one that starts with a $ gets another ("$$").
 */
function textOf(flight: string, value: string): string | null {
  if (value.startsWith("$$")) return value.slice(1);
  if (!value.startsWith("$")) return value;
  const chunk = /^\$[0-9a-f]+$/.test(value) ? new RegExp(`(?<![0-9a-f])${value.slice(1)}:T([0-9a-f]+),`).exec(flight) : null;
  if (!chunk) return null;
  const at = chunk.index + chunk[0].length;
  const bytes = parseInt(chunk[1]!, 16);
  return new TextDecoder().decode(new TextEncoder().encode(flight.slice(at, at + bytes)).subarray(0, bytes));
}

/** The JSON value (an array or an object) that starts at `start`, and where it ends; undefined when none does. */
function jsonAt(flight: string, start: number): { value: unknown; end: number } | undefined {
  let depth = 0;
  let inString = false;
  for (let i = start; i < flight.length; i++) {
    const c = flight[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === "[" || c === "{") depth++;
    else if ((c === "]" || c === "}") && --depth === 0) {
      try {
        return { value: JSON.parse(flight.slice(start, i + 1), (_, v) => (typeof v === "string" ? textOf(flight, v) : v)) as unknown, end: i + 1 };
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

/** The value of `"<key>":` in the data, where it is a list. */
function listAt(flight: string, key: string): unknown {
  const at = flight.indexOf(`"${key}":[`);
  return at < 0 ? undefined : jsonAt(flight, at + key.length + 3)?.value;
}

/** The page's list, read from its scripts; a string saying what is wrong when it cannot be read (Drift). */
export function readListing(scripts: readonly string[]): Listing | string {
  const flight = flightOf(scripts);
  const events = z.array(entry).safeParse(listAt(flight, "initialEvents"));
  if (!events.success) return `the page's events changed: ${events.error.issues[0]?.path.join(".")} ${events.error.issues[0]?.message}`;
  const later = z.array(z.object({ date: z.string() })).safeParse(listAt(flight, "moreEvents"));
  if (!later.success) return "the page's later events changed";
  if (events.data.length > 0 && !events.data.some((e) => rowsOf(e, null) !== null)) return "no event has a title, a date and an Instagram link";
  return { events: events.data, laterDates: later.data.map((e) => e.date) };
}

/** The venue's point on an event's own page (its schema.org Event); null when the page gives none. */
export function pointOf(scripts: readonly string[]): Point | null {
  const geo = z.object({ location: z.object({ geo: z.object({ latitude: z.number(), longitude: z.number() }) }) });
  for (const script of scripts) {
    if (!script.includes('"GeoCoordinates"')) continue;
    try {
      for (const thing of [JSON.parse(script)].flat()) {
        const found = thing?.["@type"] === "Event" ? geo.safeParse(thing) : null;
        if (found?.success) return { lat: found.data.location.geo.latitude, lng: found.data.location.geo.longitude };
      }
    } catch {
      // not the page's schema.org data
    }
  }
  return null;
}

const oneLine = (s: Text) => (s ?? "").replace(/\s+/g, " ").trim() || null;
const nextDay = (iso: string) => new Date(Date.parse(`${iso}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** The dates an event is on; none for one over more than MAX_DAYS. */
export function datesOf(e: Pick<Entry, "date" | "endDate">): string[] {
  const out: string[] = [];
  for (let d = e.date!; d <= (e.endDate ?? e.date!); d = nextDay(d)) if (out.push(d) > MAX_DAYS) return [];
  return out;
}

/** The Instagram post the event is from, else its account's profile. */
export function instagramOf(e: Pick<Entry, "sourceUrl" | "account">): string | null {
  const post = /^https:\/\/(?:www\.)?instagram\.com\/(?:[\w.]+\/)?(p|reel)\/([\w-]+)/.exec(e.sourceUrl ?? "");
  if (post) return `https://www.instagram.com/${post[1]}/${post[2]}/`;
  return e.account && /^[\w.]+$/.test(e.account) ? `https://www.instagram.com/${e.account}/` : null;
}

/** One event as a row for each day it is on; null for one with no title, date or Instagram link, which the command counts as unreadable. */
export function rowsOf(e: Entry, point: Point | null, city: CityId = "kbh"): Row[] | null {
  const title = oneLine(e.title);
  const url = instagramOf(e);
  if (!title || !url || !isRealDate(e.date ?? "") || (e.endDate && !isRealDate(e.endDate))) return null;
  const time = /^\d{2}:\d{2}$/.test(e.startTime ?? "") && e.startTime !== GUESSED ? e.startTime! : null;
  const dates = datesOf(e);
  return dates.map((date) => ({
    id: dates.length > 1 ? `${e.id}-${date}` : e.id,
    title,
    date,
    time,
    venue: oneLine(e.location?.name),
    address: null,
    point,
    area: city,
    priceDKK: null,
    free: null,
    priceText: null,
    soldOut: /\b(?:sold[\s-]?out|udsolgt)\b/i.test(title) ? true : null,
    cancelled: /\b(?:cancell?ed|aflyst)\b/i.test(title),
    url,
    account: e.account ?? null,
    ticketUrl: null,
    categories: e.categories ?? [],
    description: oneLine(e.description),
  }));
}

export const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
