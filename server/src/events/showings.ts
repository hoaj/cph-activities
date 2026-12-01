/** Row -> showings: one title at one place at one start. A day runs from 05:00 to 05:00 the next morning. */
import type { Item } from "../collect/types";

export type { Point } from "../collect/types";

/** What a row's own page adds (KultuNaut, brugbyen). Filled by the collector, like the point of a row whose source gives none. */
export interface RowPage {
  priceText?: string | null;
  priceMin?: number | null;
  priceMax?: number | null;
  free?: boolean | null;
  description?: string | null;
  address?: string | null;
  /** The days the page lists, for a brugbyen row that shows another day than the one it was found on. */
  days?: { date: string; time: string | null; endTime: string | null }[];
}
export type Row = Item & { page?: RowPage };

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

const addDays = (date: string, n: number): string => new Date(Date.parse(date + "T12:00:00Z") + n * 86400_000).toISOString().slice(0, 10);
/** The day a clock time of a calendar date belongs to: 04:59 is still the evening before. */
export const dayOf = (date: string, time: string | null): string => (time !== null && time < "05:00" ? addDays(date, -1) : date);

function showing(row: Row, date: string, time: string | null, endTime: string | null): Showing {
  const end = time !== null && endTime !== null && endTime !== time ? `${endTime <= time ? addDays(date, 1) : date}T${endTime}` : null;
  return { row, day: dayOf(date, time), start: time === null ? null : `${date}T${time}`, end };
}

export function showings(row: Row): Showing[] {
  // brugbyen answers a search for a day with the date a recurring event shows first: only its page knows the others
  if (row.extra.shownDate && row.extra.shownDate !== row.date) {
    return (row.page?.days ?? []).filter((d) => d.date === row.date).map((d) => showing(row, d.date, d.time, d.endTime));
  }
  const times = [...new Set(row.times?.length ? row.times : [row.time])];
  let next = false;
  return times.map((t, i) => {
    // without their own ends, only the last of several showings has the row's
    const end = row.endTimes ? (row.endTimes.find((e, k) => e !== null && row.times![k] === t) ?? null) : i === times.length - 1 ? row.endTime : null;
    // "22 & 00.30": listed after an evening showing, the early ones are the next morning's
    next ||= i > 0 && t !== null && t < "05:00" && times[i - 1]! >= "05:00";
    return showing(row, next && t! < "05:00" ? addDays(row.date, 1) : row.date, t, end);
  });
}
