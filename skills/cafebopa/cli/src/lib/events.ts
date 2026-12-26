// Pure helpers that turn the cards on Café Bopa's events page into the command's rows.
//
// A card is one item of the site's events list: a title, a meta line (a date or a period, and the hours) and a text.
// Its text may hold a programme, one line per evening ("Fredag 18. december – DJ Ddal – House / Disko / Groove"):
// each such line is a row, and the card's own period ("18. december til 31. december, fredag og lørdag") is none.
// A card with no such lines is a row when its meta line gives one day. Dates carry no year: the weekday picks it.

export const VENUE = "Café Bopa";
export const ADDRESS = "Løgstørgade 8, 2100 København Ø";
export const ORIGIN = "https://www.cafebopa.dk";
export const EVENTS_URL = `${ORIGIN}/events`;

export type Entry = { href: string | null; title: string | null; meta: string[]; text: string[] | null };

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
const clean = (s: string) => s.replace(/\s+/g, " ").trim();

// A status the café puts before or after a name: "AFLYST – DJ Ddal", "DJ Ddal (UDSOLGT)".
const WORD = String.raw`(udsolgt|sold[\s-]?out|aflyst|cancell?ed|udskudt|postponed)(?!\p{L})`;
const LEADING = new RegExp(String.raw`^[(\[]?\s*${WORD}\s*(?:[)\]]\s*[-–—:!|]*|[-–—:!|]+)\s*`, "iu");
const TRAILING = new RegExp(String.raw`(?:\s*[-–—:|]\s*|\s*[(\[]\s*)${WORD}\s*[)\]!.]*\s*$`, "iu");

/** The text without its status words, and the status they gave. */
export function statusOf(raw: string): { title: string; soldOut: true | null; cancelled: boolean } {
  let title = clean(raw);
  let soldOut: true | null = null;
  let cancelled = false;
  for (;;) {
    const m = LEADING.exec(title) ?? TRAILING.exec(title);
    if (!m) break;
    if (/^(?:udsolgt|sold)/i.test(m[1]!)) soldOut = true;
    else cancelled = true;
    title = (title.slice(0, m.index) + title.slice(m.index + m[0].length)).trim();
  }
  return { title, soldOut, cancelled };
}

const MONTHS = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];
const WEEKDAYS = ["søndag", "mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag"];
/** "december", "dec." or "Dec" as 0-11; -1 for a word that is no month. */
const monthOf = (word: string) => MONTHS.findIndex((m) => m === word.toLowerCase() || (word.length >= 3 && m.startsWith(word.toLowerCase())));

// "Fredag 18. december", "18. dec. 2026", "lørdag d. 19. december"
const DAY = String.raw`(?:(mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)\s+(?:d(?:en)?\.?\s+)?)?(\d{1,2})\.\s*(\p{L}+)\.?(?:\s+(\d{4}))?`;
const DAY_AT_START = new RegExp(String.raw`^${DAY}(?!\p{L})\s*(?:[-–—:|,]\s*)?(.*)$`, "iu");
const DAY_ANYWHERE = new RegExp(String.raw`(?<!\p{L})${DAY}(?!\p{L})`, "giu");
const NEW_YEARS_EVE = /(?<!\p{L})nytårsaften(?:\s+(\d{4}))?/iu;

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * The day a weekday, a day and a month name: the year whose date falls on that weekday (one at most, among last year,
 * this year and next). Without a weekday, the given year, else the first on or after a month before `today`. Null
 * when the month is no month, the date does not exist, or no year has it on that weekday.
 */
export function dayOf(parts: { weekday?: string; day: string; month: string; year?: string }, today: string): string | null {
  const month = monthOf(parts.month);
  if (month < 0) return null;
  const y = Number(today.slice(0, 4));
  const years = parts.year ? [Number(parts.year)] : [y - 1, y, y + 1];
  const dates = years.map((year) => `${year}-${String(month + 1).padStart(2, "0")}-${parts.day.padStart(2, "0")}`).filter(isRealDate);
  if (parts.weekday) {
    const hit = dates.filter((d) => WEEKDAYS[new Date(`${d}T12:00:00Z`).getUTCDay()] === parts.weekday!.toLowerCase());
    return hit.length === 1 ? hit[0]! : null;
  }
  return parts.year ? (dates[0] ?? null) : (dates.find((d) => d >= addDays(today, -31)) ?? null);
}

/** `Kl 22 - 03`, `22:00 – 03:00`, `Fra 17:30 ...` as its start and its end; null for text that names no clock time. */
export function hoursOf(text: string): { time: string | null; endTime: string | null } | null {
  const m = /^(kl\.?|fra(?:\s+kl\.?)?)?\s*(\d{1,2})(?:[.:](\d{2}))?(?:\s*[-–—]\s*(\d{1,2})(?:[.:](\d{2}))?)?\s*(?:\.{2,}|…)?$/i.exec(clean(text));
  if (!m || !(m[1] || m[3] || m[4])) return null;
  const at = (h: string | undefined, min = "00") => (h && Number(h) < 24 && Number(min) < 60 ? `${h.padStart(2, "0")}:${min}` : null);
  const time = at(m[2], m[3]);
  return time ? { time, endTime: at(m[4], m[5]) } : null;
}

/** `100 kr.`, `Entré 50,-` as 100 and 50; `Gratis entré` and `Fri entré` as free. Null for text that is no price. */
export function priceOf(text: string): Pick<Row, "priceDKK" | "free" | "priceText"> | null {
  const t = clean(text);
  const amount = /(?<![\d/])(\d{1,5})(?:,\d{2})?\s*(?:kr\.?|dkk|,-)(?!\p{L})/iu.exec(t)?.[1];
  if (amount && !/\d+\s*[-–/]\s*\d+/.test(t)) return { priceDKK: Number(amount), free: Number(amount) === 0, priceText: t };
  if (/^(?:gratis|fri)\s+(?:entré|adgang)[.!]?$/i.test(t)) return { priceDKK: 0, free: true, priceText: t };
  return null;
}

// What is not open to all: a members' evening, or the café closed for a private party.
const MEMBERS = /(?<!\p{L})(?:kun for medlemmer|members[- ]only|only for members|medlemsaften|lukket (?:arrangement|selskab|for selskab))(?!\p{L})/iu;
/** Text that says a row is only for members, or for a private party; the command leaves such a row out. */
export const membersOnly = (text: string) => MEMBERS.test(text);

// A name that names nobody ("DJ", "DJ TBA", "annonceres senere") or says there is nothing ("Lukket", "Ingen DJ", "Privat fest").
const NO_EVENT = /^(?:(?:dj['’]?s?\s*)?(?:tba|tbc|tbd|annonceres(?: senere)?|(?:mere )?følger(?: snart)?|kommer snart)|dj['’]?s?|ingen (?:dj|musik|live|koncert|event).*|privat(?:t|e)?\s*(?:fest|arrangement|selskab).*|closed|.*(?<!\p{L})lukket(?!\p{L}).*)[.!]?$/iu;
/** A name that is no named event: no row, and nothing missing. */
export const noEvent = (name: string) => NO_EVENT.test(clean(name));

const slug = (s: string) => fold(s).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const pageOf = (href: string | null) => {
  if (!href) return EVENTS_URL;
  try {
    const url = new URL(href, `${ORIGIN}/`);
    return url.origin === ORIGIN ? url.href : EVENTS_URL;
  } catch {
    return EVENTS_URL;
  }
};

type Read = { row: Row; doubt: string | null } | { unreadable: string | null } | null;

/**
 * The day of a date match, and the day it would be without its weekday when that weekday picks another year than the
 * nearest one: the café may have written the wrong weekday, and the evening may be on that nearer day.
 */
function dayAt(m: RegExpExecArray | RegExpMatchArray, today: string): { date: string | null; doubt: string | null } {
  const parts = { weekday: m[1], day: m[2]!, month: m[3]!, year: m[4] };
  const date = dayOf(parts, today);
  const near = dayOf({ ...parts, weekday: undefined }, today);
  return { date, doubt: m[1] && date && near !== date ? near : null };
}

/** A line with a day in a form no programme line has ("Fre. 25. dec", "25/12", "Fredag 25. og lørdag 26. december"), as the days it may be; null for none. */
function otherDays(line: string, today: string): (string | null)[] | null {
  if (new RegExp(String.raw`${DAY}\s*(?:til|[-–—])\s*${DAY}`, "iu").test(line)) return null; // a period
  if (/(?<!\d)\d{1,2}\/\d{1,2}(?!\d)/.test(line)) return [null];
  const days = [...line.matchAll(DAY_ANYWHERE)].filter((m) => monthOf(m[3]!) >= 0).map((m) => dayOf({ day: m[2]!, month: m[3]!, year: m[4] }, today));
  return days.length ? days : null;
}

/** The rest of a programme line, "DJ Ddal – House / Disko" or "AFLYST – DJ Ddal – 22-03 – 50 kr.", as its row. */
function lineRow(date: string, rest: string, card: Entry, cardHours: ReturnType<typeof hoursOf>): Row | null {
  const { title: text, ...status } = statusOf(rest);
  let hours = cardHours;
  let price: ReturnType<typeof priceOf> = null;
  const words: string[] = [];
  // "20:00 - 21:30" and "kl. 22 – 03" are hours, not two parts
  const joined = text.replace(/((?:kl\.?\s*)?\d{1,2}[.:]\d{2}|kl\.?\s*\d{1,2})\s*[-–—]\s*(\d{1,2}(?:[.:]\d{2})?)(?!\d)/giu, "$1-$2")
    // "22 - 03" as a part of its own, and "kl. 21: DJ Ddal"
    .replace(/(^|\s[-–—|]\s+)(\d{1,2})\s*[-–—]\s*(\d{1,2})(?=\s*$|\s+[-–—|]\s)/gu, "$1$2-$3")
    .replace(/^(kl\.?\s*\d{1,2}(?:[.:]\d{2})?(?:-\d{1,2}(?:[.:]\d{2})?)?)\s*:\s+/iu, "$1 – ");
  for (const part of joined.split(/\s+[-–—|]\s+/).map(clean).filter(Boolean)) {
    const h = hoursOf(part);
    const p = h ? null : priceOf(part);
    if (h) hours = h;
    else if (p) price = p;
    else words.push(part);
  }
  const [name, ...about] = words;
  if (!name) return null;
  return toRow(card, name, date, hours, price, about.join(" – ") || null, status);
}

function toRow(card: Entry, title: string, date: string, hours: ReturnType<typeof hoursOf>, price: ReturnType<typeof priceOf>, description: string | null, status: Pick<Row, "soldOut" | "cancelled">): Row {
  const time = hours?.time ?? null;
  return {
    // a showing has no id on the site: its name, its day and its start make one
    id: [slug(title), date, time?.replace(":", "")].filter(Boolean).join("-"),
    title,
    date,
    time,
    endTime: hours?.endTime ?? null,
    venue: VENUE,
    address: ADDRESS,
    area: "kbh",
    priceDKK: price?.priceDKK ?? null,
    free: price?.free ?? null,
    priceText: price?.priceText ?? null,
    ...status,
    url: pageOf(card.href),
    ticketUrl: null,
    description,
  };
}

/** One programme line: its row, or unreadable with its day when the line has a day but no readable name or date; null for a line that is no programme line. */
function readLine(line: string, card: Entry, cardHours: ReturnType<typeof hoursOf>, today: string): Read {
  const m = DAY_AT_START.exec(clean(line));
  if (!m || monthOf(m[3]!) < 0) return null;
  // "18. december til 31. december": a period, as in the card's meta line, is no evening of its own
  if (/^(?:til(?!\p{L})|\d{1,2}\.\s*\p{L})/iu.test(m[5]!)) return null;
  const { date, doubt } = dayAt(m, today);
  const row = date ? lineRow(date, m[5]!, card, cardHours) : null;
  return row ? { row, doubt } : { unreadable: date };
}

/** The rows of one card, and how many lines or cards of it in the period (or with no readable date) could not be read. */
export function readCard(card: Entry, sel: Pick<Selection, "today" | "from" | "to">): { rows: Row[]; unreadable: number } {
  const meta = card.meta.map(clean).filter(Boolean);
  const hours = meta.map(hoursOf).find(Boolean) ?? null;
  const inPeriod = (date: string | null) => !date || (date >= sel.from && date <= sel.to);
  const rows: Row[] = [];
  let unreadable = 0;
  let programme = false;
  const others: (string | null)[][] = [];
  for (const line of card.text ?? []) {
    const r = readLine(line, card, hours, sel.today);
    if (!r) {
      const days = otherDays(clean(line), sel.today);
      if (days) others.push(days);
      continue;
    }
    programme = true;
    if ("row" in r) {
      if (!noEvent(r.row.title)) rows.push(r.row);
      if (r.doubt && inPeriod(r.doubt)) unreadable++;
    } else if (inPeriod(r.unreadable)) unreadable++;
  }
  // in a programme, a line with a day the command cannot read may be an evening of the period
  if (programme) return { rows, unreadable: unreadable + others.filter((days) => days.some(inPeriod)).length };

  // No programme: the card is an event of its own when its meta line gives one day.
  const { title, ...status } = statusOf(card.title ?? "");
  if (title && noEvent(title)) return { rows, unreadable: 0 };
  const found = meta.flatMap((t) => [...t.matchAll(DAY_ANYWHERE)].filter((m) => monthOf(m[3]!) >= 0).map((m) => dayAt(m, sel.today)));
  const days = found.map((d) => d.date);
  const doubt = found.some((d) => d.doubt && inPeriod(d.doubt)) ? 1 : 0;
  const eve = meta.map((t) => NEW_YEARS_EVE.exec(t)).find(Boolean);
  const date = days.length === 1 ? days[0]! : days.length === 0 && eve ? dayOf({ day: "31", month: "december", year: eve[1] }, sel.today) : null;
  if (!date || !title) {
    // a period ("1. til 20. december") or a card with no readable day; it counts when it may be in the period
    const known = days.filter((d): d is string => d !== null).sort();
    const overlaps = known.length === days.length && known.length > 0 ? known[0]! <= sel.to && known[known.length - 1]! >= sel.from : true;
    return { rows, unreadable: overlaps ? 1 : 0 };
  }
  const price = meta.map(priceOf).find(Boolean) ?? null;
  const text = (card.text ?? []).map(clean).filter(Boolean).join("\n") || null;
  return { rows: [toRow(card, title, date, hours, price, text, status)], unreadable: doubt };
}

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number };

export function selectEvents(cards: readonly Entry[], sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  // the page renders its list once per screen size: a card seen before adds nothing
  const cardsSeen = new Set<string>();
  for (const card of cards) {
    const key = JSON.stringify(card);
    if (cardsSeen.has(key)) continue;
    cardsSeen.add(key);
    const read = readCard(card, sel);
    unreadable += read.unreadable;
    for (const row of read.rows) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      if (row.date < sel.from || row.date > sel.to) continue;
      const text = `${row.title} ${card.title ?? ""} ${row.description ?? ""}`;
      if (membersOnly(text)) continue;
      if (row.cancelled && !sel.includeCancelled) continue;
      if (!words.every((w) => fold(text).includes(w))) continue;
      rows.push(row);
    }
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return {
    source: "Café Bopa (cafebopa.dk)",
    total: rows.length,
    // The café edits its page by hand, and may take tonight's DJ off once the night has begun.
    complete: sel.from > sel.today && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
