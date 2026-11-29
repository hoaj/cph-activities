// Which days an event is on, and when. Billetto's `local_dates` lists the coming days of a `scheduled` event; for any
// other kind it holds only the first and the last date, which say nothing about the days between.
const MONTHS = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
const DAY_S = 24 * 3600;

export type Hit = { kind: string; local_dates: number[]; starts_at?: string | null; start_time?: number | null; end_time?: number | null };
export type When = {
  ongoing: boolean;
  /** Local Copenhagen time, `YYYY-MM-DDTHH:MM`. */
  startsAt: string | null;
  endsAt: string | null;
  /** The days the event is on, or null when Billetto only gives a period. */
  days: string[] | null;
  /** The clock time is another date's of the same event. */
  timeMayDiffer: boolean;
};

/** Unix seconds as local Copenhagen time, `YYYY-MM-DDTHH:MM`. */
export const localTime = (unix: number | null | undefined): string | null =>
  unix == null ? null : new Date(unix * 1000).toLocaleString("sv-SE", { timeZone: "Europe/Copenhagen" }).slice(0, 16).replace(" ", "T");

const isoDay = (n: number): string => `${String(n).slice(0, 4)}-${String(n).slice(4, 6)}-${String(n).slice(6, 8)}`;
const nextDay = (day: string): string => new Date(Date.parse(`${day}T12:00:00Z`) + DAY_S * 1000).toISOString().slice(0, 10);

/** `05 dec 2026 kl. 10:00`, the next date of the event as Billetto shows it. Null for any other wording. */
export function shownStart(text: string | null | undefined): string | null {
  const m = /^(\d{1,2})\.? ([a-z]{3})[a-z]*\.? (\d{4}) kl\. (\d{2}:\d{2})$/i.exec(text?.trim() ?? "");
  const month = m ? MONTHS.indexOf(m[2]!.toLowerCase()) : -1;
  return m && month >= 0 ? `${m[3]}-${String(month + 1).padStart(2, "0")}-${m[1]!.padStart(2, "0")}T${m[4]}` : null;
}

/** When the event is, seen from a search of `from` to `to`; null when it is scheduled and none of its days is in there. */
export function whenOf(h: Hit, from: string, to: string | undefined, fromStart: number): When | null {
  const startsAt = localTime(h.start_time);
  const endsAt = localTime(h.end_time);
  if (h.kind === "scheduled") {
    const days = h.local_dates.map(isoDay).sort();
    const day = days.find((d) => d >= from && (to === undefined || d <= to));
    if (!day) return null;
    const shown = shownStart(h.starts_at);
    const start = shown?.slice(11) ?? startsAt?.slice(11);
    const end = endsAt?.slice(11);
    return {
      ongoing: false,
      startsAt: start ? `${day}T${start}` : null,
      endsAt: start && end && end !== start ? `${end < start ? nextDay(day) : day}T${end}` : null,
      days,
      timeMayDiffer: shown?.slice(0, 10) !== day,
    };
  }
  const short = h.start_time != null && h.end_time != null && h.end_time - h.start_time < DAY_S;
  return {
    ongoing: h.start_time != null && h.start_time < fromStart,
    startsAt,
    endsAt,
    days: startsAt && (short || h.local_dates.length === 1) ? [startsAt.slice(0, 10)] : null,
    timeMayDiffer: false,
  };
}
