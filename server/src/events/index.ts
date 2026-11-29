/** Rows of any sources and dates -> the events of one day (hoaj/cph-activities#70). Pure: no I/O. */
import type { Source } from "../collect/types";
import { group, LIMITS, type Group, type Limits } from "./merge";
import { inScope } from "./scope";
import { byStart, showings, type Point, type Row } from "./showings";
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

function toEvent(g: Group): Event {
  const rows = g.map((s) => s.row);
  const timed = g.find((s) => s.start);
  return {
    day: g[0]!.day,
    title: plainTitle(rows[0]!.title),
    start: timed?.start ?? null,
    end: g.find((s) => s.end && timed && s.end > timed.start!)?.end ?? null,
    venue: first(rows, (r) => r.venue),
    // an address without a number is often only the institution's name
    address: first(rows, (r) => [r.address, r.page?.address].find((a) => a && /\d/.test(a))) ?? first(rows, (r) => r.address ?? r.page?.address),
    point: first(rows, (r) => r.point),
    price: first(rows, priceOf) ?? { kind: "unknown", min: null, max: null, text: first(rows, (r) => r.priceText ?? r.page?.priceText) },
    soldOut: rows.some((r) => r.extra.onSale === false || saysSoldOut(r.title)),
    description: first(rows, (r) => { const text = r.extra.description ?? r.page?.description; return text ? endText(text, r.source) : null; }),
    links: rows.flatMap((r) => (r.url ? [{ source: r.source, url: r.url }] : [])).filter((l, i, all) => all.findIndex((o) => o.url === l.url) === i),
    rows,
  };
}

/** One source says so. A source that also lists it as going ahead has moved it or put it up again. */
const cancelled = (g: Group): boolean =>
  [...new Set(g.map((s) => s.row.source))].some((source) => g.filter((s) => s.row.source === source).every((s) => s.row.extra.cancelled || saysCancelled(s.row.title)));

/** Sorted by start; events with no start last. Hand in the next date's rows too: the day ends at 05:00 there. */
export function toEvents(rows: Row[], day: string, limits: Limits = LIMITS): Event[] {
  const today = rows.flatMap(showings).filter((s) => s.day === day);
  return group(today, limits)
    .filter((g) => g.some((s) => inScope(s.row)) && !cancelled(g))
    .map(toEvent)
    .sort((a, b) => byStart(a, b) || a.title.localeCompare(b.title, "da"));
}
