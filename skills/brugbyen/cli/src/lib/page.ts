// Reads what an event's own page adds: its days, price and address.
import { withoutContacts } from "./contacts";
import { parseDateText } from "./when";

export type Price = { text: string; minDKK: number | null; maxDKK: number | null; free: boolean | null };
export type Day = { date: string; time: string | null; endTime: string | null };
/** The page's calendar: the days of an event that repeats, with each day's times. */
export type Occurrence = { date: { hour_start?: string | null; hour_end?: string | null } };
export type Occurrences = Record<string, Occurrence[] | Record<string, Occurrence>>;

/** "Gratis", not "Gratis for medlemmer" or "Børn: Gratis". */
const FREE = /^(?:fri entré|gratis(?: adgang| entré)?|free(?: entry)?)[\s.!]*$/i;
const NUMBER = "(?:\\d{1,3}(?:\\.\\d{3})+|\\d+)(?:,\\d{2}|\\.\\d{2}(?!\\d))?";
/** "195-395 kr", "75 kr", "120,-". */
const AMOUNT = new RegExp(`(?<![\\d.,-])(?:(${NUMBER})\\s*[-–]\\s*)?(${NUMBER})(?:\\s*(?:kr|kroner|dkk)(?!\\p{L})|\\s*,-)`, "giu");
/** A group's or a companion's price, or a surcharge, is no ticket price. */
const NO_TICKET = /^(?:gruppe|ledsager|prisforhøjelse)(?!\p{L})/iu;
/** What no amount may be read beside: numbers that are no amounts (ages aside), fees, discounts, other labels of the kind above. */
const AGE = /(?:under|over|fra)\s+\d{1,2}(?!\d)|\d{1,2}(?:\s*[-–]\s*\d{1,2})?(?:\s*år(?!\p{L})|\+)/giu;
const UNCLEAR = /\d|\+\s*$|(?<!\p{L})(?:rabat|gebyr|inkl|ekskl|men|grupper?|ledsagere?|prisforhøjelse)(?!\p{L})/iu;


const number = (s: string) => Number(s.replace(/\.(?=\d{3})/g, "").replace(",", "."));

const clock = (s: string | null | undefined) => (s && /^\d\d:\d\d/.test(s) ? s.slice(0, 5) : null);

/** Every day the page lists: the calendar's, else the date it shows. A period, whose days it does not say, is none. */
export function daysOf(occurrences: Occurrences | unknown[] | null | undefined, dateText: string | null): Day[] {
  const days = Array.isArray(occurrences)
    ? []
    : Object.entries(occurrences ?? {}).flatMap(([date, times]) => Object.values(times).map((t) => ({ date, time: clock(t.date.hour_start), endTime: clock(t.date.hour_end) })));
  if (days.length) return days;
  const w = parseDateText(dateText);
  return w.startDate && w.startDate === w.endDate ? [{ date: w.startDate, time: w.startTime, endTime: w.endTime }] : [];
}

/** The amounts of one line; null when it is not understood in every part. */
function amountsOf(line: string): number[] | null {
  if (FREE.test(line)) return [0];
  const amounts: number[] = [];
  let end = 0;
  for (const m of line.matchAll(AMOUNT)) {
    const label = line.slice(end, m.index).replace(/^[\s.,;:/]+/, "").replace(AGE, "");
    end = m.index + m[0].length;
    if (NO_TICKET.test(label)) continue;
    if (UNCLEAR.test(label)) return null;
    amounts.push(...[m[1], m[2]].filter((x) => x !== undefined).map(number));
  }
  return /\d/.test(line.slice(end).replace(AGE, "")) || (!amounts.length && end === 0) ? null : amounts;
}

/** "Gratis", "50 kr.", or a line per kind of ticket. Null when the page has none. Numbers only where every line is understood. */
export function parsePrice(value: string | string[] | Record<string, string> | null | undefined): Price | null {
  const lines = (typeof value === "string" ? [value] : Object.values(value ?? {})).map((l) => withoutContacts(l).trim()).filter(Boolean);
  if (!lines.length) return null;
  const text = lines.join(", ");
  const found = lines.map(amountsOf);
  const amounts = found.flatMap((x) => x ?? []);
  // "free" for some and a price for others is no range
  if (found.includes(null) || !amounts.length || (amounts.includes(0) && amounts.some((x) => x > 0))) return { text, minDKK: null, maxDKK: null, free: null };
  const max = Math.max(...amounts);
  return { text, minDKK: Math.min(...amounts), maxDKK: max, free: max === 0 };
}

/** A street and its number, such as "Vesterbrogade 4B" or "Valgårdsvej 4-8"; not a room, such as "Sal 2". */
const STREET = /^(?!(?:sal|salen|lokale|mødelokale|scene|hal|hallen|rum|studie|etage|bygning|port|indgang|opgang|plan)\s)\p{Lu}[\p{L}.' -]*\p{L}\.?\s+\d+\s?[A-Za-z]?(?:\s?[-–]\s?\d+[A-Za-z]?)?$/iu;

/**
 * "Valgårdsvej 4, 2500 Valby"; null without a street. Some pages have no line for the street, which is then last in the
 * place's heading: "Copenhagen Visitor Service, Vesterbrogade 4B".
 */
export function addressOf(street: string[], postal: string | null, city: string | null, heading: string | null = null): string | null {
  // the last part that is a street, and what follows it (a floor)
  const parts = heading && !/kontaktperson/i.test(heading) ? heading.split(",").map((p) => p.trim()) : [];
  const at = parts.findLastIndex((p) => STREET.test(p));
  const lines = street.filter(Boolean).join(", ") || (at < 0 ? "" : parts.slice(at).join(", "));
  return lines ? [lines, [postal, city].filter(Boolean).join(" ")].filter(Boolean).join(", ") : null;
}

/** The teaser and the body, whole, with e-mail addresses and phone numbers removed. */
export const wholeText = (teaser: string | null, body: string | null): string | null =>
  withoutContacts([teaser, body].map((s) => s?.trim()).filter(Boolean).join("\n")) || null;
