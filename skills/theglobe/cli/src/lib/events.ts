// Pure helpers that turn The Globe's events page into the command's rows.

export const VENUE = "The Globe Irish Pub";
export const ADDRESS = "Nørregade 43-45, 1165 København K";
export const EVENTS_URL = "https://www.the-globe.dk/events/";

/** One item of the page. `month` and `day` stand only on the first item of a month and of a day. */
export type Entry = Record<"month" | "day" | "weekday" | "title" | "time", string | null> & { text: string[] | null };
export type Category = "Events" | "Live Music";
export type Page = { category: Category; events: readonly Entry[] };
/** An item with the day it stands under; null when that day cannot be read. */
export type Dated = { entry: Entry; date: string | null };

export type Row = {
  id: string;
  title: string;
  category: Category;
  date: string;
  time: string | null;
  endTime: string | null;
  venue: string;
  address: string;
  area: "cph";
  priceDKK: number | null;
  free: boolean | null;
  priceText: string | null;
  soldOut: true | null;
  cancelled: boolean;
  url: string;
  ticketUrl: string | null;
  description: string | null;
};

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** `January 7th` as 2027-01-07: the first of `years` in which it is the weekday the page gives; null for anything else. */
export function dateOf(day: string, weekday: string | null, years: readonly number[]): string | null {
  const m = /^(\p{L}+)\s+(\d{1,2})(?:st|nd|rd|th)/u.exec(day.trim());
  const month = MONTHS.indexOf(m?.[1]!.toLowerCase() ?? "") + 1;
  if (!m || !month) return null;
  for (const year of years) {
    const iso = `${year}-${String(month).padStart(2, "0")}-${m[2]!.padStart(2, "0")}`;
    if (isRealDate(iso) && WEEKDAYS[new Date(`${iso}T12:00:00Z`).getUTCDay()] === weekday?.trim().toLowerCase()) return iso;
  }
  return null;
}

/** Each item with its day. The page writes the year only beside the months of a later year ("2027 January"). */
export function withDates(events: readonly Entry[], today: string): Dated[] {
  const now = Number(today.slice(0, 4));
  let years = [now, now + 1];
  let date: string | null = null;
  return events.map((entry) => {
    if (entry.month) {
      const year = /\b(20\d{2})\b/.exec(entry.month)?.[1];
      years = year ? [Number(year)] : [now, now + 1];
    }
    // the items after it have no day of their own, so one that cannot be read leaves them without a day too
    if (entry.day) date = dateOf(entry.day, entry.weekday, years);
    return { entry, date };
  });
}

/** `19:15`; null for anything else. */
export function timeOf(text: string | null): string | null {
  const m = /^(\d{1,2})[.:](\d{2})$/.exec(text?.trim() ?? "");
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? `${m[1]!.padStart(2, "0")}:${m[2]}` : null;
}

// A status before or after the title: "CANCELLED - Big Quiz Night", "Big Quiz Night (SOLD OUT)", "BIG QUIZ NIGHT CANCELLED".
const WORD = String.raw`(sold[\s-]?out|fully booked|cancell?ed|postponed|udsolgt|aflyst|udskudt)(?!\p{L})`;
const LEADING = new RegExp(String.raw`^[(\[*]*\s*${WORD}[\s)\]*\-–—:!|]+`, "iu");
const TRAILING = new RegExp(String.raw`(?:^|[\s\-–—:|(\[*]+(?:now\s+)?)${WORD}[\s)\]*!.]*$`, "iu");

/** The title without its status words, and the status they gave. */
export function statusOf(raw: string): { title: string; soldOut: true | null; cancelled: boolean } {
  let title = raw.replace(/\s+/g, " ").trim();
  let soldOut: true | null = null;
  let cancelled = false;
  for (;;) {
    const m = LEADING.exec(title) ?? TRAILING.exec(title);
    if (!m) break;
    if (/^(?:sold|fully|udsolgt)/i.test(m[1]!)) soldOut = true;
    else cancelled = true;
    title = (title.slice(0, m.index) + title.slice(m.index + m[0].length)).trim();
  }
  // a title that is nothing but the status keeps it, so the row still says what it is
  return { title: title || raw.trim(), soldOut, cancelled };
}

const AMOUNT = /(?<![\d.,])(\d+)(?:[.,]00)?\s*(?:kr\b|dkk\b|,-)/gi;
const ENTRY = /\b(?:per person|p\.?p\b|entry|entrance|admission|cover charge|tickets?)/i;
const PRIZE = /\b(?:prizes?|win|winners?|worth|rollover)\b/i;
/**
 * The line of the text that says what coming costs ("50 KR CASH PER PERSON"); the other amounts are prizes. Two amounts give
 * none: the text has them. Free only when a line says the entrance is, with no condition.
 */
export function priceOf(text: readonly string[]): Pick<Row, "priceDKK" | "free" | "priceText"> {
  const lines = text.filter((l) => ENTRY.test(l) && !PRIZE.test(l) && l.match(AMOUNT));
  if (lines.length) {
    const priceText = lines.join(" / ");
    const amounts = [...priceText.matchAll(AMOUNT)].map((m) => Number(m[1]));
    const priceDKK = amounts.length === 1 ? amounts[0]! : null;
    return { priceDKK, free: priceDKK === 0 ? null : false, priceText };
  }
  const free = text.find((l) => /^(?:free (?:entry|entrance|admission)|(?:entry|entrance|admission) (?:is )?free)(?: for all)?[\s!.]*$/i.test(l));
  return free ? { priceDKK: 0, free: true, priceText: free } : { priceDKK: null, free: null, priceText: null };
}

/** `Chelsea Vs Aston Villa`: a match on the pub's screens, which is no event of the map, filed under Events by mistake. */
export const isMatch = (title: string | null): boolean => /\S\s+vs?\.?\s+\S/i.test(title ?? "");

/** One item as a row; null for one with no readable day or title, which the command counts as unreadable. */
export function toRow({ entry, date }: Dated, category: Category): Row | null {
  const { title, ...status } = statusOf(entry.title ?? "");
  if (!date || !title) return null;
  const time = timeOf(entry.time);
  const text = (entry.text ?? []).map((l) => l.trim()).filter(Boolean);
  return {
    // the page gives an item no id and no page of its own
    id: [date, time?.replace(":", ""), fold(title).replace(/[^\p{L}\d]+/gu, "-").replace(/^-|-$/g, "")].filter(Boolean).join("-"),
    title,
    category,
    date,
    time,
    endTime: null,
    venue: VENUE,
    address: ADDRESS,
    area: "cph",
    ...priceOf(text),
    ...status,
    url: EVENTS_URL,
    ticketUrl: null,
    description: text.join("\n") || null,
  };
}

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number };

export function selectEvents(pages: readonly Page[], sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const { category, events } of pages) {
    for (const item of withDates(events, sel.today)) {
      if (category === "Events" && isMatch(item.entry.title)) continue;
      const row = toRow(item, category);
      if (!row) {
        // An item dated outside the period says nothing about it.
        if (!item.date || (item.date >= sel.from && item.date <= sel.to)) unreadable++;
        continue;
      }
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      if (row.date < sel.from || row.date > sel.to) continue;
      if (row.cancelled && !sel.includeCancelled) continue;
      if (!words.every((w) => fold(`${row.title} ${row.category} ${row.description ?? ""}`).includes(w))) continue;
      rows.push(row);
    }
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return {
    source: "The Globe Irish Pub (the-globe.dk)",
    total: rows.length,
    // The page is of upcoming events, and may drop today's once they have begun.
    complete: sel.from > sel.today && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
