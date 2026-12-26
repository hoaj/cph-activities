/** Rows of any sources and dates -> the events of one day (hoaj/cph-activities#70). Pure: no I/O. */
import { cleanText } from "../collect/normalise";
import type { Source } from "../collect/types";
import { group, LIMITS, type Group, type Limits } from "./merge";
import { inScope } from "./scope";
import { byStart, showings, type Point, type Row, type Showing } from "./showings";
import { endText, plainTitle, saysCancelled, saysSoldOut } from "./text";

export type { Point, Row, RowPage } from "./showings";
export { dayOf } from "./showings";

export interface Price {
  kind: "free" | "known" | "unknown";
  min: number | null;
  max: number | null;
  text: string | null;
}

export interface Event {
  day: string;
  title: string;
  /** Copenhagen time, "2026-12-05T23:00". */
  start: string | null;
  end: string | null;
  /** The row's own text for where it is; the place it belongs to is found from these three. */
  venue: string | null;
  address: string | null;
  point: Point | null;
  price: Price;
  soldOut: boolean;
  /** At most 300 characters; ends with "..." when it was cut off. */
  description: string | null;
  /** The organiser's own page, when a source links to it: where «Læs mere» goes, before `links`. */
  home: string | null;
  /** The lead's first. */
  links: { source: Source; url: string }[];
  /** Every row of the event, the lead first. */
  rows: Row[];
}

function priceOf(row: Row): Price | null {
  for (const p of [row, row.page]) {
    if (!p) continue;
    if (p.free || (p.priceMin === 0 && p.priceMax === 0)) return { kind: "free", min: 0, max: 0, text: p.priceText ?? null };
    if (p.priceMin != null) return { kind: "known", min: p.priceMin, max: p.priceMax ?? null, text: p.priceText ?? null };
  }
  return null;
}

/** The first row's value, in lead order, that is there. */
function first<T>(rows: Row[], get: (r: Row) => T | null | undefined): T | null {
  for (const r of rows) {
    const v = get(r);
    if (v != null && v !== "") return v;
  }
  return null;
}

/** "Planted Gade 1", not "3. sal" or a postcode. */
const STREET = /\p{L}{2,}\.?\s+\d+\s?[A-Za-z]?(?![\p{L}\d])(?!\.?\s*sal)/u;

const isCancelled = (r: Row): boolean => !!r.extra.cancelled || !!r.homeCancelled || saysCancelled(r.title);

/** Christmas Eve, Christmas Day, New Year's Eve and New Year's Day. */
const HOLIDAY = /-(12-24|12-25|12-31|01-01)$/;
/** By Date's getUTCDay. */
const WEEKDAYS = ["sunday|søndag", "monday|mandag", "tuesday|tirsdag", "wednesday|onsdag", "thursday|torsdag", "friday|fredag", "saturday|lørdag"];

/** These read Instagram posts, so their date may be worked out from a pattern. A venue's own listing gives its own dates. */
const FROM_POSTS = new Set<Source>(["mato", "instagram", "polomaps"]);

/** "through to December", "frem til december": where a weekly pattern's season ends, and then its hours are the season's too. */
const SEASON = /(?<!\p{L})(?:through(?:\s+to)?|until|till|indtil|frem\s+til)\s+(?:the\s+end\s+of\s+|udgangen\s+af\s+)?(?:january|february|march|april|may|june|july|august|september|october|november|december|januar|februar|marts|maj|juni|juli|oktober)(?!\p{L})/iu;

/**
 * A date worked out from a weekly pattern (#444): from a post, on a holiday, and a text that says it is every week on
 * that weekday, alone or in a list of them. The venue has announced nothing for the date. A start of its own counts as
 * an announcement, unless the same sentence names where the pattern's season ends; such a season's Boxing Day counts as
 * a holiday too (#462).
 */
function assumed(s: Showing): boolean {
  const text = `${s.row.title} ${s.row.extra.text ?? s.row.extra.description ?? ""}`;
  const boxingDay = s.row.date.endsWith("-12-26");
  if (!(HOLIDAY.test(s.row.date) || boxingDay) || !FROM_POSTS.has(s.row.source)) return false;
  const day = WEEKDAYS[new Date(`${s.row.date}T12:00:00Z`).getUTCDay()]!;
  const others = "(?:(?:\\p{L}+day|\\p{L}+dag)(?:\\s*,\\s*|\\s+(?:and|og|&)\\s+))*";
  const weekly = `(?<!\\p{L})(?:weekly|every|each|recurring|hver(?:\\s+eneste)?)\\s+(?:on\\s+)?${others}(?:${day})`;
  if (new RegExp(`${weekly}[^.!?\\n]*?${SEASON.source}`, "iu").test(text)) return true;
  return !s.start && !boxingDay && new RegExp(weekly, "iu").test(text);
}

/** What a link may be: a web address. Nothing else is shown. */
const web = (url: string): boolean => /^https?:\/\//i.test(url) && URL.canParse(url);

function toEvent(g: Group): Event {
  const rows = g.map((s) => s.row);
  const live = rows.filter((r) => !isCancelled(r));
  const timed = g.find((s) => s.start);
  return {
    day: g[0]!.day,
    title: plainTitle(rows[0]!.title),
    start: timed?.start ?? null,
    end: g.find((s) => s.end && timed && s.end > timed.start!)?.end ?? null,
    venue: first(rows, (r) => r.venue),
    // an address without a street number is often only the venue or its institution again
    address: first(rows, (r) => [r.address, r.page?.address].find((a) => a && STREET.test(a))) ?? first(rows, (r) => r.address ?? r.page?.address),
    point: first(rows, (r) => r.point),
    price: first(rows, priceOf) ?? { kind: "unknown", min: null, max: null, text: first(rows, (r) => r.priceText ?? r.page?.priceText) },
    soldOut: live.some((r) => r.extra.onSale === false || saysSoldOut(r.title)),
    description: first(rows, (r) => { const text = r.extra.description ?? cleanText(r.page?.description, Infinity); return text ? endText(text, r.source) : null; }),
    home: first(live, (r) => [r.page?.home, r.extra.home].find((u) => u && web(u))),
    links: live.flatMap((r) => (r.url && web(r.url) ? [{ source: r.source, url: r.url }] : [])).filter((l, i, all) => all.findIndex((o) => o.url === l.url) === i),
    rows,
  };
}

/** One source says so. A source that also lists it as going ahead has moved it or put it up again. */
const cancelled = (g: Group): boolean =>
  [...new Set(g.map((s) => s.row.source))].some((source) => g.filter((s) => s.row.source === source).every((s) => isCancelled(s.row)));

/** Sorted by start; events with no start last. Hand in the next date's rows too: the day ends at 05:00 there. */
export function toEvents(rows: Row[], day: string, limits: Limits = LIMITS): Event[] {
  const today = rows.flatMap(showings).filter((s) => s.day === day);
  return group(today, limits)
    .filter((g) => g.some((s) => inScope(s.row)) && !cancelled(g) && !g.every(assumed))
    .map(toEvent)
    .sort((a, b) => byStart(a, b) || a.title.localeCompare(b.title, "da"));
}
