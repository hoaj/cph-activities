/** Row -> showings: one title at one place at one start. A day runs from 05:00 to 05:00 the next morning. */
import { addDays } from "../clock";
import type { Item } from "../collect/types";

export type { Point } from "../collect/types";

/** What a row's own page adds (KultuNaut, brugbyen). Filled by the collector, like the point of a row whose source gives none. */
export interface RowPage {
  priceText?: string | null;
  priceMin?: number | null;
  priceMax?: number | null;
  free?: boolean | null;
  description?: string | null;
  /** The whole text. Kept, not served. */
  text?: string | null;
  address?: string | null;
  /** The organiser's own page, when the page links to it. */
  home?: string | null;
  /** The start the page's end belongs to, "YYYY-MM-DDTHH:MM" (Facebook). */
  start?: string | null;
  /** The end, HH:MM, of the showing at `start`, when the list row has none (Facebook). */
  endTime?: string | null;
  /** The days the page lists (brugbyen): for a row that shows another day than the one it was found on, or only the first of a day's times. */
  days?: { date: string; time: string | null; endTime: string | null }[];
}
/** `homeCancelled`: the organiser's own page says this date is cancelled (collect/homes.ts). */
export type Row = Item & { page?: RowPage; homeCancelled?: boolean };

/** Earliest first; those with no start last. */
export const byStart = (a: { start: string | null }, b: { start: string | null }): number =>
  a.start === b.start ? 0 : a.start === null ? 1 : b.start === null ? -1 : a.start < b.start ? -1 : 1;

export interface Showing {
  row: Row;
  /** The day it belongs to, YYYY-MM-DD. */
  day: string;
  /** Copenhagen time, YYYY-MM-DDTHH:MM. */
  start: string | null;
  end: string | null;
}

/** The day a clock time of a calendar date belongs to: 04:59 is still the evening before. */
export const dayOf = (date: string, time: string | null): string => (time !== null && time < "05:00" ? addDays(date, -1) : date);
/** The day a Copenhagen time ("2026-12-06T02:00") belongs to. */
export const dayOfTime = (t: string): string => dayOf(t.slice(0, 10), t.slice(11));

function showing(row: Row, date: string, time: string | null, endTime: string | null): Showing {
  const end = time !== null && endTime !== null && endTime !== time ? `${endTime <= time ? addDays(date, 1) : date}T${endTime}` : null;
  return { row, day: dayOf(date, time), start: time === null ? null : `${date}T${time}`, end };
}

/** The page's end, only for the showing its start names: a page may hold another date's times. */
const pageEnd = (row: Row, time: string | null): string | null => (row.page?.endTime && row.page.start === `${row.date}T${time}` ? row.page.endTime : null);

export function showings(row: Row): Showing[] {
  // brugbyen answers a search for a day with the date a recurring event shows first, and one time: only its page knows the others.
  // The page was read once, so a time of the day's own that it does not list is newer.
  const listed = (row.page?.days ?? []).filter((d) => d.date === row.date);
  const otherDate = !!row.extra.shownDate && row.extra.shownDate !== row.date;
  if (otherDate || (listed.length > 1 && listed.some((d) => d.time === row.time))) return listed.map((d) => showing(row, d.date, d.time, d.endTime));
  const times = [...new Set(row.times?.length ? row.times : [row.time])];
  let next = false;
  return times.map((t, i) => {
    // without their own ends, only the last of several showings has the row's
    const end = row.endTimes ? (row.endTimes.find((e, k) => e !== null && row.times![k] === t) ?? null) : i === times.length - 1 ? (row.endTime ?? pageEnd(row, t)) : null;
    // "22 & 00.30": listed after an evening showing, the early ones are the next morning's
    next ||= i > 0 && t !== null && t < "05:00" && times[i - 1]! >= "05:00";
    return showing(row, next && t! < "05:00" ? addDays(row.date, 1) : row.date, t, end);
  });
}
