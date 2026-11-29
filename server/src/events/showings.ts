/** Row -> showings: one title at one place at one start. A day runs from 05:00 to 05:00 the next morning. */
import type { Item } from "../collect/types";

export interface Point {
  lat: number;
  lng: number;
}

/** What a row's own page adds (KultuNaut, brugbyen), and its point once its place has one. Filled by the collector. */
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
export type Row = Item & { page?: RowPage; point?: Point | null };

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
  // the end of a row with several times is its last showing's
  return times.map((t, i) => showing(row, row.date, t, i === times.length - 1 ? row.endTime : null));
}
