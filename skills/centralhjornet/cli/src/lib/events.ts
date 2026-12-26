// Pure helpers that turn a block of Centralhjørnet's calendar page into the command's rows. The page is free text the
// bar writes by hand, so every rule here is strict: a block whose date or hours do not read exactly is unreadable,
// never guessed.

export const VENUE = "Centralhjørnet";
export const ADDRESS = "Kattesundet 18, 1458 København K";
export const CALENDAR_URL = "https://www.centralhjornet.dk/kalender.aspx";

type Text = string | null | undefined;
/** One block of the page as the Operation picks it: its container's id, the date column's lines, the heading, the text's lines. */
export type Block = { id: Text; when: string[] | null; title: Text; text: string[] | null };

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  endTime: string | null;
  venue: string;
  address: string | null;
  area: "kbh";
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

/** The text on one line, without the zero-width spaces the page's editor leaves everywhere; null when empty. */
export function plain(s: Text): string | null {
  return (s ?? "").replace(/[\u200b-\u200d\u2060\ufeff]/g, "").replace(/\s+/g, " ").trim() || null;
}
const linesOf = (lines: string[] | null) => (lines ?? []).map(plain).filter((l): l is string => l !== null);

// A status the bar puts before or after the title: "JULE/NYTÅRSFROKOST – UDSOLGT".
const WORD = String.raw`(udsolgt|aflyst|udskudt)(?!\p{L})`;
const LEADING = new RegExp(String.raw`^[(\[]?\s*${WORD}\s*(?:[)\]]\s*[-–—:!|]*|[-–—:!|]+)\s*`, "iu");
const TRAILING = new RegExp(String.raw`(?:\s*[-–—:|]\s*${WORD}[\s!.]*|\s*[(\[]\s*${WORD}[^)\]]*[)\]][\s!.]*)$`, "iu");

/** The title without its status words, and the status they gave. */
export function statusOf(raw: string): { title: string; soldOut: true | null; cancelled: boolean } {
  let title = raw;
  let soldOut: true | null = null;
  let cancelled = false;
  for (;;) {
    const m = LEADING.exec(title) ?? TRAILING.exec(title);
    if (!m) break;
    if (/^udsolgt/i.test(m[1] ?? m[2]!)) soldOut = true;
    else cancelled = true;
    title = (title.slice(0, m.index) + title.slice(m.index + m[0].length)).trim();
  }
  return { title, soldOut, cancelled };
}

const WEEKDAYS = ["søndag", "mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag"];
const MONTHS = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const dayNumber = (date: string) => Date.parse(`${date}T12:00:00Z`) / 86_400_000;
const weekdayOf = (date: string) => WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()]!;
const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * A day and month with no year, as the date nearest to today among last year, this year and next: the page lists
 * December's and January's shows side by side, and keeps some that are over. Null for no such date.
 */
export function yearOf(day: number, month: number, today: string): string | null {
  const year = Number(today.slice(0, 4));
  const dates = [year - 1, year, year + 1].map((y) => iso(y, month, day)).filter(isRealDate);
  dates.sort((a, b) => Math.abs(dayNumber(a) - dayNumber(today)) - Math.abs(dayNumber(b) - dayNumber(today)));
  return dates[0] ?? null;
}

const TIME = String.raw`(\d{1,2})(?:[.:](\d{2}))?`;
const at = (h: string | undefined, min = "00") => (h && Number(h) < 24 && Number(min) < 60 ? `${h.padStart(2, "0")}:${min}` : null);

/** `kl. 20:00`, `kl. 12–16` or `kl 19` as its start and its end; null for anything else. */
export function hoursOf(text: Text): { time: string; endTime: string | null } | null {
  const m = new RegExp(String.raw`^kl\.?\s*${TIME}(?:\s*[-–]\s*${TIME})?$`, "i").exec(plain(text) ?? "");
  const time = at(m?.[1], m?.[2]);
  const endTime = at(m?.[3], m?.[4]);
  return time && (endTime || !m?.[3]) ? { time, endTime } : null;
}

/** `13/12`, or `10/1-27` with its year, under the weekday the line above names; null when it does not read or the weekday is wrong. */
export function dateOf(weekday: Text, text: Text, today: string): string | null {
  const day = fold(plain(weekday) ?? "");
  const m = /^(\d{1,2})\/(\d{1,2})(?:\s*-\s*(\d{2}|\d{4}))?$/.exec(plain(text) ?? "");
  if (!m || !WEEKDAYS.includes(day)) return null;
  // the weekday only confirms the date: one that falls on another day is a typo, never a hint at another year
  const date = m[3] ? iso(m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]), Number(m[2]), Number(m[1])) : yearOf(Number(m[1]), Number(m[2]), today);
  return date && isRealDate(date) && weekdayOf(date) === day ? date : null;
}

/**
 * A price the text's paragraphs name, with the sentence it stands in (`kr. 595,- pr. person inkluderer mad …` is 595). Only a
 * sentence that is nothing but `Gratis entré` or `Fri entré` makes it free; the page rarely names a price, so most are null.
 */
export function priceOf(lines: readonly string[]): Pick<Row, "priceDKK" | "free" | "priceText"> {
  for (const sentence of lines.flatMap((l) => l.split(/(?<=[.!?])\s+(?=\p{Lu})/u))) {
    const m = /\bkr\.?\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,-|,00)?(?!\d)|(?<![\d.,])(\d{1,3}(?:\.\d{3})+|\d+)(?:,-|,00)?\s*(?:kr\.?(?!\p{L})|kroner\b|dkk\b)/iu.exec(sentence);
    if (m) return { priceDKK: Number((m[1] ?? m[2])!.replace(/\./g, "")), free: false, priceText: sentence };
    if (/^(?:gratis|fri) (?:entré|adgang)[.!]?$/i.test(sentence)) return { priceDKK: 0, free: true, priceText: sentence };
  }
  return { priceDKK: null, free: null, priceText: null };
}

/** The showings a block names, each a date and its hours; null when the date column does not read. */
type Showing = { date: string; time: string; endTime: string | null };
type Dates = { showings: Showing[] } | { showings: null; first: string; last: string } | null;

/**
 * `alle dage` / `1.–24.` / `december` / `alle dage kl. 19 undtagen 24. december kl. 23`: one showing a day, at its own
 * hour on the days named after `undtagen`. Any other wording of the last line reads as the days without showings, which
 * the command counts as unreadable.
 */
function rangeOf(lines: string[], today: string): Dates {
  const days = /^(\d{1,2})\.\s*[-–]\s*(\d{1,2})\.$/.exec(lines[1] ?? "");
  const month = MONTHS.indexOf(fold(lines[2] ?? "")) + 1;
  if (!days || !month || Number(days[1]) > Number(days[2])) return null;
  const first = yearOf(Number(days[1]), month, today);
  const last = first && iso(Number(first.slice(0, 4)), month, Number(days[2]));
  if (!first || !last || !isRealDate(last)) return null;
  const rule = new RegExp(String.raw`^alle dage (kl\.?\s*\d{1,2}(?:[.:]\d{2})?)(?:\s+undtagen\s+(.+))?$`, "i").exec(lines[3] ?? "");
  const hours = hoursOf(rule?.[1]);
  // a fifth line could be another exception ("undtagen 24. december" on its own line): not read past
  if (!rule || !hours || lines.length > 4) return { showings: null, first, last };
  const except = new Map<string, Showing>();
  for (const part of rule[2]?.split(/\s*(?:,|\bog\b)\s*/) ?? []) {
    const m = new RegExp(String.raw`^(\d{1,2})\.\s*(\p{L}+)\s+(kl\.?\s*\d{1,2}(?:[.:]\d{2})?)$`, "iu").exec(part);
    const date = m && MONTHS.indexOf(fold(m[2]!)) + 1 === month ? iso(Number(first.slice(0, 4)), month, Number(m[1])) : null;
    const h = hoursOf(m?.[3]);
    if (!date || !h || date < first || date > last) return { showings: null, first, last };
    except.set(date, { date, ...h });
  }
  const showings: Showing[] = [];
  for (let date = first; date <= last; date = addDays(date, 1)) showings.push(except.get(date) ?? { date, ...hours });
  return { showings };
}

/** The block's showings from its date column: `søndag` / `13/12` / `kl. 16:00`, or a range of days. */
export function datesOf(when: string[] | null, today: string): Dates {
  const lines = linesOf(when);
  if (fold(lines[0] ?? "") === "alle dage") return rangeOf(lines, today);
  const date = dateOf(lines[0], lines[1], today);
  const hours = hoursOf(lines[2]);
  if (!date) return null;
  // the lines after the hours are a note on booking a table; one that is another time or a bare status word is not read past
  const more = lines.slice(3).some((l) => hoursOf(l) || new RegExp(String.raw`^\W*${WORD}\W*$`, "iu").test(l));
  return hours && !more ? { showings: [{ date, ...hours }] } : { showings: null, first: date, last: date };
}

/** The block's rows, or the days it spans when they are all that reads (null when not even they do): both count as unreadable. */
export function toRows(b: Block, today: string): { rows: Row[] } | { rows: null; first: string; last: string } | { rows: null } {
  const dates = datesOf(b.when, today);
  if (!dates) return { rows: null };
  const block = /^site-container-(\d+)$/.exec(b.id ?? "")?.[1];
  const { title, ...status } = statusOf(plain(b.title) ?? "");
  const span = dates.showings ? { first: dates.showings[0]!.date, last: dates.showings.at(-1)!.date } : dates;
  if (!dates.showings || !block || !title) return { rows: null, ...span };
  const lines = linesOf(b.text);
  // the heading is the text's first line
  const paragraphs = fold(lines[0] ?? "") === fold(plain(b.title) ?? "") ? lines.slice(1) : lines;
  const description = paragraphs.join(" ") || null;
  const price = priceOf(paragraphs);
  return {
    rows: dates.showings.map((s) => ({
      // the block's container is the show's; one block can hold a showing a day
      id: `${block}-${s.date}-${s.time.replace(":", "")}`,
      title,
      date: s.date,
      time: s.time,
      endTime: s.endTime,
      venue: VENUE,
      address: ADDRESS,
      area: "kbh",
      ...price,
      ...status,
      url: CALENDAR_URL,
      ticketUrl: null,
      description,
    })),
  };
}

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number };

export function selectEvents(blocks: readonly Block[], sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const block of blocks) {
    const read = toRows(block, sel.today);
    if (!read.rows) {
      // A block whose days are known and lie outside the period says nothing about it; one with no readable date might.
      if (!("first" in read) || (read.first <= sel.to && read.last >= sel.from)) unreadable++;
      continue;
    }
    for (const row of read.rows) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      if (row.date < sel.from || row.date > sel.to) continue;
      if (row.cancelled && !sel.includeCancelled) continue;
      if (!words.every((w) => fold(`${row.title} ${row.description ?? ""}`).includes(w))) continue;
      rows.push(row);
    }
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return {
    source: "Centralhjørnet (centralhjornet.dk)",
    total: rows.length,
    // The page is written by hand and may drop a show once it is over.
    complete: sel.from > sel.today && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
