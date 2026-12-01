// Reads what an event's own page adds: its days, price and address.
import { parseDateText } from "./when";

export type Price = { text: string; minDKK: number | null; maxDKK: number | null; free: boolean | null };
export type Day = { date: string; time: string | null; endTime: string | null };
/** The page's calendar: the days of an event that repeats, with each day's times. */
export type Occurrences = Record<string, { date: { hour_start?: string | null; hour_end?: string | null } }[]>;

const EMAIL = /[\p{L}\p{N}._+-]{1,64}@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
const AMOUNT = /(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2}))?\s*kr(?!\p{L})/giu;
const GRATIS = /(?<!\p{L})gratis(?!\p{L})/iu;

const clock = (s: string | null | undefined) => (s && /^\d\d:\d\d/.test(s) ? s.slice(0, 5) : null);

/** Every day the page lists: the calendar's, else the date it shows. A period, whose days it does not say, is none. */
export function daysOf(occurrences: Occurrences | unknown[] | null | undefined, dateText: string | null): Day[] {
  const days = Array.isArray(occurrences)
    ? []
    : Object.entries(occurrences ?? {}).flatMap(([date, times]) => times.map((t) => ({ date, time: clock(t.date.hour_start), endTime: clock(t.date.hour_end) })));
  if (days.length) return days;
  const w = parseDateText(dateText);
  return w.startDate && w.startDate === w.endDate ? [{ date: w.startDate, time: w.startTime, endTime: w.endTime }] : [];
}

/** "Gratis", "50 kr.", or a line per kind of ticket. Null when the page has none. */
export function parsePrice(value: string | string[] | null | undefined): Price | null {
  const lines = (Array.isArray(value) ? value : [value ?? ""]).map((l) => l.replace(EMAIL, "[e-mail]").trim()).filter(Boolean);
  if (!lines.length) return null;
  const amounts = lines.flatMap((l) => {
    const found = [...l.matchAll(AMOUNT)].map((m) => Number(`${m[1]!.replaceAll(".", "")}.${m[2] ?? "0"}`));
    return found.length ? found : GRATIS.test(l) ? [0] : [];
  });
  const text = lines.join(", ");
  if (!amounts.length) return { text, minDKK: null, maxDKK: null, free: null };
  const max = Math.max(...amounts);
  return { text, minDKK: Math.min(...amounts), maxDKK: max, free: max === 0 };
}

/** "Valgårdsvej 4, 2500 Valby"; null without a street. */
export function addressOf(street: string[], postal: string | null, city: string | null): string | null {
  const lines = street.filter(Boolean).join(", ");
  return lines ? [lines, [postal, city].filter(Boolean).join(" ")].filter(Boolean).join(", ") : null;
}

/** The teaser and the body, whole, with e-mail addresses removed. */
export const wholeText = (teaser: string | null, body: string | null): string | null =>
  [teaser, body].map((s) => s?.trim()).filter(Boolean).join("\n").replace(EMAIL, "[e-mail]") || null;
