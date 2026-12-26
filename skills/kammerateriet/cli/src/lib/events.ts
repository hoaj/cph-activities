// Pure helpers that turn an event of Kammerateriet's calendar page into the command's row.
import { inCity } from "../../../../cities";

export const CALENDAR_URL = "https://kammerateriet.dk/kalender/";
/** The two bars, a few houses apart in Svendborg's harbour: the page's footer, and what the calendar says of Bogholderiet. */
const KAMMERATERIET = { venue: "Kammerateriet", address: "Frederiksø 16, 5700 Svendborg" };
const BOGHOLDERIET = { venue: "Bogholderiet", address: "Frederiksø 2, 5700 Svendborg" };

export type Entry = Record<"id" | "meta" | "title" | "text" | "location" | "booking", string | null>;

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  endTime: null;
  venue: string | null;
  address: string | null;
  area: "svendborg";
  priceDKK: 0 | null;
  free: true | null;
  priceText: string | null;
  ageFrom: number | null;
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

// A status put before or after the title: "AFLYST: Musikbanko", "Ølsmagning (UDSOLGT)".
const WORD = String.raw`(udsolgt|aflyst|udskudt)(?!\p{L})`;
const LEADING = new RegExp(String.raw`^[(\[]?\s*${WORD}\s*(?:[)\]]\s*[-–—:!|]*|[-–—:!|]+)\s*`, "iu");
const TRAILING = new RegExp(String.raw`(?:\s*[-–—:|]\s*|\s*[(\[]\s*)${WORD}\s*[)\]!.]*\s*$`, "iu");
// In capitals it needs no mark beside it: "Ølsmagning UDSOLGT", but not "NÆSTEN UDSOLGT".
const CAPITALS = /^(UDSOLGT|AFLYST|UDSKUDT)\s+|(?<!(?<!\p{L})(?:[Nn]æsten|NÆSTEN|[Ii]kke|IKKE|[Ss]nart|SNART))\s+(UDSOLGT|AFLYST|UDSKUDT)[\s!.]*$/u;

/** The title without its status words, and the status they gave. */
export function statusOf(raw: string): { title: string; soldOut: true | null; cancelled: boolean } {
  let title = raw.trim();
  let soldOut: true | null = null;
  let cancelled = false;
  for (;;) {
    const m = LEADING.exec(title) ?? TRAILING.exec(title) ?? CAPITALS.exec(title);
    if (!m) break;
    if (/^udsolgt/i.test((m[1] ?? m[2])!)) soldOut = true;
    else cancelled = true;
    title = (title.slice(0, m.index) + title.slice(m.index + m[0].length)).trim();
  }
  return { title, soldOut, cancelled };
}

const MONTHS = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];

/** "Mandag d. 28. december 2026 · kl. 19.30 · På Bogholderiet" as its day and start; null without a real day. */
export function startOf(meta: string | null): { date: string; time: string | null } | null {
  const day = /(\d{1,2})\. (\p{L}+) (\d{4})/u.exec(meta ?? "");
  const month = MONTHS.indexOf(day?.[2]!.toLowerCase() ?? "") + 1;
  if (!day || !month) return null;
  const date = `${day[3]}-${String(month).padStart(2, "0")}-${day[1]!.padStart(2, "0")}`;
  const time = /kl\. ([01]?\d|2[0-3])\.([0-5]\d)(?!\d)/.exec(meta!);
  return isRealDate(date) ? { date, time: time ? `${time[1]!.padStart(2, "0")}:${time[2]}` : null } : null;
}

/**
 * Where an event is. Beside the bars' own events the calendar has festivals elsewhere in the municipality, with a place of
 * their own ("SkarøFestivalen · Søndre Stænge 2 5700 Skarø By", or only an address) or with none. Kammerateriet's own have
 * no place either, but a table there to book, or its name in the title or the text: without them the place is not known.
 */
export function placeOf(e: Entry): Pick<Row, "venue" | "address"> {
  if (/^Bogholderiet/i.test(e.location ?? "") || /· På Bogholderiet/i.test(e.meta ?? "")) return BOGHOLDERIET;
  if (!e.location) return e.booking === "kammerateriet" || /kammerateriet/i.test(`${e.title} ${e.text}`) ? KAMMERATERIET : { venue: null, address: null };
  if (/^Kammerateriet/i.test(e.location)) return KAMMERATERIET;
  const parts = e.location.split(" · ");
  const address = parts.findLast((p) => /\d{4} \p{L}/u.test(p));
  return {
    venue: parts.find((p) => p !== address) ?? null,
    address: address?.replace(/,?\s+(\d{4} \p{L})/u, ", $1").replace(/, Danmark$/, "") ?? null,
  };
}

/** Said of taking part, and of everyone: the sentence ends there, or goes on with "og". "Gratis entré før kl. 22" and "for børn" are conditions. */
const FREE = /(?:(?<!\p{L})(?:det|der) er |(?:^|[.!?] ))(gratis (?:entr[ée]|adgang|at (?:deltage|være med|spille med)))(?: for alle)?(?=[.!]|$|,? og )/iu;

/** Free when the text plainly says so. A price stands only in the text, among those of the food and the bar: not read. */
export function priceOf(text: string | null): Pick<Row, "priceDKK" | "free" | "priceText"> {
  const free = FREE.exec(text ?? "")?.[1];
  return free ? { priceDKK: 0, free: true, priceText: free[0]!.toUpperCase() + free.slice(1) } : { priceDKK: null, free: null, priceText: null };
}

/** One event as a row; null for one with no readable id, date or title, which the command counts as unreadable. */
export function toRow(e: Entry): Row | null {
  const id = /^kam-event-description-(.+)-(?:short|full)$/.exec(e.id ?? "")?.[1];
  const start = startOf(e.meta);
  const { title, ...status } = statusOf(e.title ?? "");
  if (!id || !start || !title) return null;
  const age = /skal være (?:mindst|fyldt) (\d{2}) år/i.exec(e.text ?? "");
  return {
    id,
    title,
    ...start,
    endTime: null,
    ...placeOf(e),
    area: "svendborg",
    ...priceOf(e.text),
    ageFrom: age ? Number(age[1]) : null,
    ...status,
    // An event has no page of its own, and its anchors are below its title: this opens the calendar at its date line.
    url: `${CALENDAR_URL}#:~:text=${encodeURIComponent(e.meta!).replaceAll("-", "%2D")}`,
    ticketUrl: /billet[^.!?]*?(https:\/\/\S*[^\s.,!)])/i.exec(e.text ?? "")?.[1] ?? null,
    description: e.text || null,
  };
}

// Only for members, or a bar closed for a private party. BearnaiseKlubben is no such club: anyone books a seat.
const NOT_FOR_ALL = /(?<!\p{L})(?:kun for medlemmer|forbeholdt medlemmer|medlemsaften|lukket (?:arrangement|selskab|fest))(?!\p{L})/iu;
const CLOSED = /(?<!\p{L})(?:lukket|private? (?:arrangement|selskab|fest))(?!\p{L})/iu;
/** Whether an event is not open to all: the command leaves it out. */
export const notForAll = (row: Row): boolean => CLOSED.test(row.title) || NOT_FOR_ALL.test(`${row.title} ${row.description}`);

export type Selection = { today: string; from: string; to: string; includeCancelled: boolean; limit: number };

export function selectEvents(events: readonly Entry[], sel: Selection) {
  const rows: Row[] = [];
  let unreadable = 0;
  for (const e of events) {
    const row = toRow(e);
    if (!row) {
      // An event dated outside the period says nothing about it.
      const date = startOf(e.meta)?.date;
      if (!date || (date >= sel.from && date <= sel.to)) unreadable++;
      continue;
    }
    if (row.date < sel.from || row.date > sel.to) continue;
    if (row.cancelled && !sel.includeCancelled) continue;
    if (notForAll(row)) continue;
    // A place outside the municipality.
    if (inCity("svendborg", /\d{4}(?= \p{L})/u.exec(row.address ?? "")?.[0]) === false) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return {
    source: "Kammerateriet and Bogholderiet (kammerateriet.dk)",
    total: rows.length,
    // The calendar is of upcoming events, and may drop today's once it has begun. With no event at all, an empty calendar
    // and one that could not be filled look the same.
    complete: sel.from > sel.today && unreadable === 0 && rows.length <= sel.limit && events.length > 0,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
