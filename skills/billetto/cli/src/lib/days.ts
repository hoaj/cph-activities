// Which days an event is on, and when. Billetto's `local_dates` lists the coming days of a `scheduled` event; for any
// other kind it holds only the first and the last date, which say nothing about the days between.
const MONTHS = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
const DAY_S = 24 * 3600;

export type Hit = { kind: string; local_dates?: number[] | null; starts_at?: string | null; start_time?: number | null; end_time?: number | null };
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

/** The days of `local_dates`, sorted; what is no date is left out. */
const daysOf = (h: Hit): string[] =>
  [...new Set((h.local_dates ?? []).map(isoDay))].filter((d) => !Number.isNaN(Date.parse(`${d}T12:00:00Z`)) && new Date(`${d}T12:00:00Z`).toISOString().startsWith(d)).sort();

/** A night's list also holds the morning it ends on: the list's last day, and the last of each run of days before it. */
const nightsOf = (days: string[]): string[] =>
  days.slice(0, -1).filter((d, i) => !(i > 0 && nextDay(days[i - 1]!) === d && nextDay(d) !== days[i + 1]));

/** When the event is, seen from a search of `from` to `to`; null when it is scheduled and none of its days is in there. */
export function whenOf(h: Hit, from: string, to: string | undefined, fromStart: number): When | null {
  const startsAt = localTime(h.start_time);
  const endsAt = localTime(h.end_time);
  const listed = daysOf(h);
  if (h.kind === "scheduled" && listed.length > 0) {
    const shown = shownStart(h.starts_at);
    const start = shown?.slice(11) ?? startsAt?.slice(11);
    const end = endsAt?.slice(11);
    const night = start && end && end < start && end <= "08:00" && listed.at(-1) === endsAt!.slice(0, 10);
    const days = night ? nightsOf(listed) : listed;
    const day = days.find((d) => d >= from && (to === undefined || d <= to));
    if (!day) return null;
    const at = start ? `${day}T${start}` : null;
    const timeMayDiffer = shown?.slice(0, 10) !== day;
    const ends = at !== null && endsAt !== null && endsAt > at && endsAt < `${nextDay(day)}T${start}`;
    return {
      ongoing: false,
      startsAt: at,
      // Billetto gives only the last day's end; beside another date's start it would be a made-up length
      endsAt: ends && day === days.at(-1) && !timeMayDiffer ? endsAt : null,
      days,
      timeMayDiffer,
    };
  }
  const short = h.start_time != null && h.end_time != null && h.end_time - h.start_time < DAY_S;
  return {
    ongoing: h.start_time != null && h.start_time < fromStart,
    startsAt,
    endsAt,
    days: startsAt && h.kind !== "scheduled" && (short || listed.length === 1) ? [startsAt.slice(0, 10)] : null,
    timeMayDiffer: false,
  };
}
