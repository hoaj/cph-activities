// Pure helpers that turn a Facebook page's upcoming events into the command's rows. Facebook gives each
// event's start as a Unix time; its pages show it in the viewer's time, here Copenhagen's.
import { CITIES, inCity, type CityId } from "../../../../cities";

export type FbEvent = {
  id: string;
  name: string;
  is_canceled: boolean;
  url: string;
  start_timestamp: number;
  event_creator?: { name: string } | null;
  event_place: { __typename: string; contextual_name?: string | null } | null;
};

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string;
  venue: string;
  address: string | null;
  host: string;
  page: string;
  /** The city of the address' postcode; null when it has none of a known city: a page's name says nothing of where it is. */
  area: CityId | null;
  cancelled: boolean;
  url: string;
};

const DAY = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Copenhagen", year: "numeric", month: "2-digit", day: "2-digit" });
const CLOCK = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Copenhagen", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** The Copenhagen date of a Unix time. */
export const dayOfTimestamp = (t: number): string => DAY.format(new Date(t * 1000));

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const text = (s: string | null | undefined): string | null => {
  const t = (s ?? "").replace(/\s+/g, " ").trim();
  return t || null;
};

/**
 * "ANKER2450", "https://www.facebook.com/ANKER2450/" or "facebook.com/ANKER2450/events": the page's own path. A page
 * with only a numeric id is read by it: its link is `profile.php?id=<id>` or `people/<name>/<id>/`.
 */
export function pagePath(s: string): string | null {
  const t = s.trim().replace(/^(https?:\/\/)?(www\.|m\.)?facebook\.com/i, "");
  const id = /^\/*profile\.php\?([^#]*&)?id=(\d+)/i.exec(t)?.[2];
  if (id) return id;
  const p = t
    .replace(/[?#].*$/, "")
    .replace(/\/(events|upcoming_hosted_events|past_hosted_events)?\/?$/, "")
    .replace(/^\/+/, "")
    .replace(/^people\/[^/]+\/(\d+)$/i, "$1");
  return /^[\w.-]+$/.test(p) && p.toLowerCase() !== "profile.php" ? p : null;
}

/** By the postcode, the four digits before a town's name: "Frederiksgade 2, 5700 Svendborg". */
function areaOf(address: string | null): CityId | null {
  const postcode = address?.match(/\b\d{4}(?= \p{L})/gu)?.at(-1);
  return (Object.keys(CITIES) as CityId[]).find((city) => inCity(city, postcode)) ?? null;
}

/** One row per event; an event with no title is left out. `hostName` is the page's own name. */
export function toRow(e: FbEvent, page: string, hostName: string | null): Row | null {
  const title = text(e.name);
  if (!title) return null;
  const start = new Date(e.start_timestamp * 1000);
  const host = text(e.event_creator?.name) ?? hostName ?? page;
  const place = text(e.event_place?.contextual_name);
  // a place the host typed is an address when it has a number; a place that is a page, or a typed name, is the venue
  const address = e.event_place?.__typename === "FreeformPlace" && place && /\d/.test(place) ? place : null;
  return {
    id: e.id,
    title,
    date: DAY.format(start),
    time: CLOCK.format(start),
    // an address names no venue: the page's own name stands in for it, not a band that co-hosts on its list
    venue: (address ? null : place) ?? hostName ?? host,
    address,
    host,
    page,
    area: areaOf(address),
    cancelled: e.is_canceled,
    url: `https://www.facebook.com/events/${e.id}/`,
  };
}

export type Selection = {
  today: string;
  from: string;
  to: string;
  includeCancelled: boolean;
  limit: number;
  /**
   * A page had more upcoming events than its reading reached (the soonest first): only the days before the last one
   * read are whole. The earliest such day over the pages, "" when such a page showed none; null when none was cut.
   */
  wholeBefore: string | null;
};

export function selectEvents(pages: readonly { page: string; hostName: string | null; events: readonly FbEvent[] }[], sel: Selection) {
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const p of pages) {
    for (const e of p.events) {
      const row = toRow(e, p.page, p.hostName);
      if (!row) {
        unreadable++;
        continue;
      }
      // two pages co-hosting one event list it twice
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      if (row.date < sel.from || row.date > sel.to) continue;
      if (row.cancelled && !sel.includeCancelled) continue;
      rows.push(row);
    }
  }
  rows.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  return {
    source: "Facebook pages",
    total: rows.length,
    // whether an event leaves "upcoming" once it has started is not known: a period that takes in today may miss some
    complete: sel.from > sel.today && (sel.wholeBefore === null || sel.to < sel.wholeBefore) && unreadable === 0 && rows.length <= sel.limit,
    // so one call over a long period can say which of its days are whole: none from this day on ("" holds none)
    wholeBefore: sel.wholeBefore === "" ? sel.from : sel.wholeBefore,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
