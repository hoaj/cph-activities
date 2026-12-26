// Pure helpers that read MATO's listing pages of a city and turn an event of them into the command's row. MATO
// (ma.to) collects events from venues' and organisers' Instagram posts; each row links to that post, never to ma.to.
import { z } from "zod";
import { inCity, type CityId } from "../../../../cities";

/** The most pages one run asks for. */
export const MAX_PAGES = 50;
/**
 * The pause between two pages, and how long after its start a run still asks for a new one: a page takes MATO 1–5 s to
 * build, and the website's collector gives a run 120 s. Tests change both.
 */
export const timing = { pauseMs: 250, maxMs: 80_000 };
/**
 * MATO's categories as its paths name them, in two halves: a day page that shows fewer events than it has is read again
 * as two pages, one per half (`+` joins categories, any of which an event may have), and a half still cut in two again.
 */
export const CATEGORIES = [
  ["food-and-drinks", "sports", "wellness", "party", "community", "kids", "workshops"],
  ["live-music", "film", "performing-arts", "talks", "comedy", "visual-arts", "markets"],
] as const;

/** The categories a night's events are in: what is asked of the day before the period. */
export const NIGHT = "party+live-music";

type Text = string | null | undefined;
const text = z.string().nullish();

/** An event as MATO's listing holds it: only the fields the command reads. */
export const entry = z.object({
  id: z.string().min(1),
  title: text,
  description: text,
  longDescription: text,
  startDate: text /* 2026-12-21T17:15:00.000+01:00 */,
  endDate: text,
  hasStartTime: z.boolean().nullish(),
  startTimeEstimated: z.boolean().nullish(),
  hasEndTime: z.boolean().nullish(),
  endTimeEstimated: z.boolean().nullish(),
  price: text /* "", "Free" or an amount: "75" */,
  priceNumeric: z.number().nullish(),
  isFreePrice: z.boolean().nullish(),
  currencySymbol: text,
  // the Instagram account that posted it, the venue's own, and the post
  username: text,
  venueUsername: text,
  shortcode: text,
  ticketLink: z.object({ href: z.string() }).nullish() /* on the few rows MATO found one for: {href, kind, sponsored} */,
  venueName: text,
  venueLocation: text,
  venueAddress: text /* often "", or a street without a postcode */,
  categories: z.array(z.object({ name: text, slug: text })).nullish(),
});
export type Entry = z.infer<typeof entry>;

/** What one listing page holds: up to 18 events, and how many it has in all. */
export type Listing = { events: Entry[]; total: number };

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  endTime: string | null;
  venue: string;
  address: string | null;
  area: CityId;
  priceDKK: number | null;
  free: boolean | null;
  priceText: string | null;
  soldOut: true | null;
  cancelled: boolean;
  url: string;
  ticketUrl: string | null;
  categories: string[];
  description: string | null;
};

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** The dates from `from` to `to`, both included. */
export function datesOf(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = new Date(`${from}T12:00:00Z`); d.toISOString().slice(0, 10) <= to; d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10));
  return out;
}

export const dayBefore = (iso: string) => new Date(Date.parse(`${iso}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/** 2026-12-21 as MATO's path names the day: 21-dec-2026. */
export const daySlug = (iso: string) => `${iso.slice(8, 10)}-${MONTHS[Number(iso.slice(5, 7)) - 1]}-${iso.slice(0, 4)}`;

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

/** The listing's `"events":[…],"pagination":{…}` in the data: the list the page shows and its count. */
export function listingOf(flight: string): { events: unknown; pagination: unknown } | undefined {
  const key = '"events":[';
  for (let at = flight.indexOf(key); at >= 0; at = flight.indexOf(key, at + 1)) {
    const events = jsonAt(flight, at + key.length - 1);
    if (!events || !flight.startsWith(',"pagination":{', events.end)) continue;
    const pagination = jsonAt(flight, events.end + ',"pagination":'.length);
    if (pagination) return { events: events.value, pagination: pagination.value };
  }
  return undefined;
}

const CLOCK = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Copenhagen", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** An ISO time with its offset, as date and clock time in Copenhagen; null for anything else. */
export function copenhagen(iso: Text): { date: string; time: string } | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(iso)) return null;
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  const [date, time] = CLOCK.format(at).split(" ") as [string, string];
  return { date, time };
}

/** Towns outside Copenhagen that an address or a venue names. */
const OUTSIDE = new RegExp(
  `(?<!\\p{L})(?:${[
    "tårnby|kastrup|den blå planet|dragør|gentofte|hellerup|experimentarium|charlottenlund|ordrup|ordrupgaard|skovshoved|klampenborg|dyrehavsbakken",
    "lyngby|virum|søllerød|holte|nærum|vedbæk|skodsborg|birkerød|hørsholm|rungsted|kokkedal|humlebæk|louisiana|fredensborg|helsingør|hillerød|allerød|farum|værløse",
    "gladsaxe|søborg|bagsværd|herlev|ballerup|skovlunde|måløv|rødovre|hvidovre|brøndby|glostrup|albertslund|vallensbæk|ishøj|taastrup|tåstrup|hedehusene|greve|solrød|køge|roskilde",
    "aarhus|odense|aalborg|malmö|malmø|malmo",
  ].join("|")})(?!\\p{L})`,
  "iu",
);
/** For each city its name in MATO's addresses, and the towns outside it. MATO has no other Danish city. */
export const LISTINGS: Partial<Record<CityId, { path: string; outside: RegExp }>> = { kbh: { path: "copenhagen", outside: OUTSIDE } };
/**
 * Whether a place is in the city: by its address' postcode when it has one, else not when the address or the venue names
 * a town outside it (most events have no address: Kurhotel Skodsborg). One that names none is taken as MATO has it, in
 * the city whose listing it is on.
 */
export function isIn(city: CityId, address: Text, venue?: Text): boolean {
  const postcode = /(?<!\d)(\d{4})(?=\s*$|,|\s+\p{L})/u.exec(address ?? "")?.[1];
  if (postcode) return inCity(city, postcode) === true;
  return !LISTINGS[city]!.outside.test(`${address ?? ""}\n${venue ?? ""}`);
}

const MEMBERS = /\bmembers[- ]only\b|\bonly for members\b|\bkun for medlemmer\b/i;

/** The event's own Instagram post, else its account's profile; null when it names neither. */
export function instagramOf(e: Pick<Entry, "shortcode" | "username" | "venueUsername">): string | null {
  if (e.shortcode && /^[\w-]+$/.test(e.shortcode)) return `https://www.instagram.com/p/${e.shortcode}/`;
  const user = e.username || e.venueUsername;
  return user && /^[\w.]+$/.test(user) ? `https://www.instagram.com/${user}/` : null;
}

/** A ticket link of the event's own: on any site but MATO's. */
export function ticketOf(link: Text): string | null {
  if (!link) return null;
  try {
    const url = new URL(link);
    return url.protocol === "https:" && !/(^|\.)ma\.to$/i.test(url.hostname) ? url.href : null;
  } catch {
    return null;
  }
}

/** MATO's price: "Free", an amount in kroner ("75"), or "" for one it does not know. */
export function priceOf(e: Pick<Entry, "price" | "priceNumeric" | "isFreePrice" | "currencySymbol">): Pick<Row, "priceDKK" | "free" | "priceText"> {
  const price = (e.price ?? "").trim();
  if (e.isFreePrice) return { priceDKK: 0, free: true, priceText: price || "Free" };
  const kroner = !e.currencySymbol || e.currencySymbol === "kr";
  if (kroner && /^\d+(?:[.,]\d+)?$/.test(price) && typeof e.priceNumeric === "number" && e.priceNumeric > 0) {
    return { priceDKK: e.priceNumeric, free: false, priceText: `${price} kr.` };
  }
  return { priceDKK: null, free: null, priceText: price || null };
}

const oneLine = (s: Text) => (s ?? "").replace(/\s+/g, " ").trim() || null;

/**
 * Whether the event belongs on the map: a place in the city (an address there, or a venue's
 * name with no address), and open to anyone for a price per time, not only to members.
 */
export function inScope(e: Entry, city: CityId): boolean {
  const venue = oneLine(e.venueName) ?? oneLine(e.venueLocation) ?? oneLine(e.venueAddress);
  if (!venue || !isIn(city, e.venueAddress, venue)) return false;
  return !MEMBERS.test(`${e.title ?? ""} ${e.description ?? ""} ${e.longDescription ?? ""}`);
}

/** One event as a row; null for one with no title, start or Instagram link, which the command counts as unreadable. */
export function toRow(e: Entry, city: CityId = "kbh"): Row | null {
  const title = oneLine(e.title);
  const start = copenhagen(e.startDate);
  const url = instagramOf(e);
  if (!title || !start || !url) return null;
  const time = e.hasStartTime === false || e.startTimeEstimated ? null : start.time;
  const end = e.hasEndTime && !e.endTimeEstimated ? copenhagen(e.endDate) : null;
  return {
    // MATO's own, one per event and date; without the time, which MATO may find later
    id: e.id,
    title,
    date: start.date,
    time,
    endTime: time && end ? end.time : null,
    venue: (oneLine(e.venueName) ?? oneLine(e.venueLocation) ?? oneLine(e.venueAddress))!,
    address: oneLine(e.venueAddress),
    area: city,
    ...priceOf(e),
    soldOut: /\b(?:sold[\s-]?out|udsolgt)\b/i.test(title) ? true : null,
    cancelled: /\b(?:cancell?ed|aflyst)\b/i.test(title),
    url,
    ticketUrl: ticketOf(e.ticketLink?.href),
    categories: (e.categories ?? []).map((c) => oneLine(c.name)).filter((c): c is string => c !== null),
    description: oneLine(e.longDescription) ?? oneLine(e.description),
  };
}

/** The page's listing, read from its scripts; a string saying what is wrong when it cannot be read (Drift). */
export function readListing(scripts: readonly string[]): Listing | string {
  const found = listingOf(flightOf(scripts));
  if (!found) return "the page holds no listing (events and pagination)";
  const events = z.array(entry).safeParse(found.events);
  if (!events.success) return `the listing's events changed: ${events.error.issues[0]?.path.join(".")} ${events.error.issues[0]?.message}`;
  const pagination = z.object({ total: z.number().int().min(0) }).safeParse(found.pagination);
  if (!pagination.success) return "the listing's pagination has no total";
  // An empty day is an empty list; events none of which can be read are a changed page.
  if (events.data.length > 0 && !events.data.some((e) => toRow(e) !== null)) return "no event in the listing has a title, a start and an Instagram link";
  return { events: events.data, total: pagination.data.total };
}

export type Selection = { today: string; from: string; to: string; city: CityId; query?: string; includeCancelled: boolean; limit: number };

const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/** The rows of the events read, for the period; `cut` when a page or day could not be read whole. */
export function selectEvents(entries: readonly Entry[], sel: Selection & { cut: boolean }) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const e of entries) {
    if (seen.has(e.id)) continue;
    seen.add(e.id);
    if (!inScope(e, sel.city)) continue;
    const row = toRow(e, sel.city);
    if (!row) {
      unreadable++;
      continue;
    }
    if (row.date < sel.from || row.date > sel.to) continue;
    if (row.cancelled && !sel.includeCancelled) continue;
    if (!words.every((w) => fold(`${row.title} ${row.venue} ${row.description ?? ""}`).includes(w))) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"} ${a.title}`.localeCompare(`${b.date} ${b.time ?? "99:99"} ${b.title}`));
  // One event from two posts, of which one gives no start, or both the same: the first, which has the start.
  const said = new Set<string>();
  const events = rows.filter((r) => {
    const event = [r.date, fold(r.title), fold(r.venue)].join("\n");
    const twice = said.has(r.time ? `${event}\n${r.time}` : event);
    said.add(event).add(`${event}\n${r.time}`);
    return !twice;
  });
  return {
    source: "MATO (ma.to), from venues' Instagram posts",
    total: events.length,
    // The listing may drop today's events once they are over; a cut page or day leaves events out.
    complete: sel.from > sel.today && !sel.cut && unreadable === 0 && events.length <= sel.limit,
    unreadable,
    events: events.slice(0, sel.limit),
  };
}
