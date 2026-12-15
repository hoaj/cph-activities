// Pure helpers that turn Billetten's monthly calendars into the command's shows.

export type CalendarShow = {
  event_no: number;
  no: number;
  event_name: string;
  location_name?: string | null;
  show_date: string;
  availability: string | number;
};

export type Show = {
  eventNo: number;
  showNo: number;
  name: string;
  venue: string | null;
  date: string;
  time: string;
  soldOut: boolean;
  fewLeft: boolean;
};

/** Every month the period touches, as the calendar takes it: year and month without a leading zero. */
export function months(from: string, to: string): { year: string; month: string }[] {
  const out: { year: string; month: string }[] = [];
  let [y, m] = from.split("-").map(Number) as [number, number];
  const [ty, tm] = to.split("-").map(Number) as [number, number];
  while (y < ty || (y === ty && m <= tm)) {
    out.push({ year: String(y), month: String(m) });
    if (++m > 12) [y, m] = [y + 1, 1];
  }
  return out;
}

/**
 * One row per show of the period, soonest first. show_date is already Copenhagen time. Availability 1 is the widget's
 * "P.t. udsolgt", 2 its "Få pladser"; the calendar sends it as a string, the event details as a number.
 */
export function toShows(data: readonly CalendarShow[], from: string, to: string): Show[] {
  return data
    .map((s) => ({
      eventNo: s.event_no,
      showNo: s.no,
      name: s.event_name.replace(/\s+/g, " ").trim(),
      venue: s.location_name?.trim() || null,
      date: s.show_date.slice(0, 10),
      time: s.show_date.slice(11, 16),
      soldOut: Number(s.availability) === 1,
      fewLeft: Number(s.availability) === 2,
    }))
    .filter((s) => s.date >= from && s.date <= to)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time) || a.eventNo - b.eventNo || a.showNo - b.showNo);
}
