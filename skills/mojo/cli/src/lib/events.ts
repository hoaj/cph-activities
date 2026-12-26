// Pure helpers that turn an event in Mojo Blues Bar's calendar into the command's row.

export const VENUE = "Mojo Blues Bar";
export const ADDRESS = "Løngangstræde 21C, 1468 København K";
const ORIGIN = "https://mojo.dk";

export type Entry = Record<"weekday" | "day" | "month" | "time" | "title" | "href" | "text" | "price" | "ticket", string | null>;

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  venue: string;
  address: string;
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

export const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

// A status the site puts before or after the title: "UDSOLGT – The Band", "The Band – AFLYST", "The Band (UDSOLGT)".
const WORD = String.raw`(udsolgt|sold[\s-]?out|aflyst|cancell?ed|udskudt|postponed|få billetter(?: tilbage)?)(?!\p{L})`;
const LEADING = new RegExp(String.raw`^[(\[]?\s*${WORD}\s*(?:[)\]]\s*[-–—:!|]*|[-–—:!|]+)\s*`, "iu");
const TRAILING = new RegExp(String.raw`(?:\s*[-–—:|]\s*|\s*[(\[]\s*)${WORD}\s*[)\]!.]*\s*$`, "iu");

/** The title without its status words, and the status they gave. */
export function statusOf(raw: string): { title: string; soldOut: true | null; cancelled: boolean } {
  let title = raw.replace(/\s+/g, " ").trim();
  let soldOut: true | null = null;
  let cancelled = false;
  for (;;) {
    const m = LEADING.exec(title) ?? TRAILING.exec(title);
    if (!m) break;
    if (/^(?:udsolgt|sold)/i.test(m[1]!)) soldOut = true;
    else if (!/^få/i.test(m[1]!)) cancelled = true;
    title = (title.slice(0, m.index) + title.slice(m.index + m[0].length)).trim();
  }
  return { title, soldOut, cancelled };
}

// The site writes them in English; the Danish ones are there should it change its language.
const WEEKDAYS: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6, son: 0, man: 1, tir: 2, ons: 3, tor: 4, fre: 5, lor: 6 };
const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, maj: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, okt: 10, nov: 11, dec: 12 };
const short = (s: string | null) => fold((s ?? "").replace(/ø/gi, "o")).trim().slice(0, 3);

export type Parts = { weekday: number; day: number; month: number; title: string; path: string };

/** What every entry has; null for one that lacks any of it. */
export function partsOf(e: Entry): Parts | null {
  const [weekday, month, day] = [WEEKDAYS[short(e.weekday)], MONTHS[short(e.month)], Number(e.day)];
  const title = e.title?.trim();
  const path = /^(?:https:\/\/mojo\.dk)?(\/[^?#\s]+)/.exec(e.href?.trim() ?? "")?.[1];
  if (weekday === undefined || month === undefined || !Number.isInteger(day) || day < 1 || day > 31 || !title || !path) return null;
  return { weekday, day, month, title, path };
}

/**
 * The date, whose year the page leaves out: a day and a month fall on another weekday the next year, so of last
 * year, this one and the next at most one fits. Null when none does.
 */
export function dateOf(p: Pick<Parts, "weekday" | "day" | "month">, today: string): string | null {
  const year = Number(today.slice(0, 4));
  for (const y of [year, year + 1, year - 1]) {
    const iso = `${y}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
    if (isRealDate(iso) && new Date(`${iso}T12:00:00Z`).getUTCDay() === p.weekday) return iso;
  }
  return null;
}

/** `21:00` or `21.00`; null for anything else. */
export function timeOf(text: string | null): string | null {
  const m = /^(\d{1,2})[.:](\d{2})$/.exec(text?.trim() ?? "");
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? `${m[1]!.padStart(2, "0")}:${m[2]}` : null;
}

/** `Free entry`, `130,-`, `1.000,-`: the amount, whether it is free, and the text as shown. */
export function priceOf(text: string | null): Pick<Row, "priceDKK" | "free" | "priceText"> {
  const priceText = text?.trim() || null;
  // not a part of a number: the "00" of "130.00 kr" is no price
  const m = /(?<!\d[.,\s]?)(\d{1,3}(?:\.\d{3})+|\d+)(?:[.,]\d{2})?\s*(?:,-|kr|dkk)/i.exec(priceText ?? "");
  if (m) {
    const priceDKK = Number(m[1]!.replace(/\./g, ""));
    return { priceDKK, free: priceDKK === 0, priceText };
  }
  return /\b(?:free|gratis)\b/i.test(priceText ?? "") ? { priceDKK: 0, free: true, priceText } : { priceDKK: null, free: null, priceText };
}

/** One event as a row; null for one whose date or title cannot be read. */
export function toRow(e: Entry, today: string): Row | null {
  const parts = partsOf(e);
  const date = parts && dateOf(parts, today);
  if (!parts || !date) return null;
  const { title, ...status } = statusOf(parts.title);
  if (!title) return null;
  const ticket = e.ticket?.trim() ?? "";
  return {
    // the last part of its page's address, and the day: the bar moves an event without giving it a new page
    id: `${parts.path.split("/").filter(Boolean).at(-1)}-${date}`,
    title,
    date,
    time: timeOf(e.time),
    venue: VENUE,
    address: ADDRESS,
    area: "kbh",
    ...priceOf(e.price),
    ...status,
    url: ORIGIN + parts.path,
    ticketUrl: /^https?:\/\//.test(ticket) ? ticket : null,
    description: e.text?.trim() || null,
  };
}

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number };

export function selectEvents(entries: readonly Entry[], sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const entry of entries) {
    const row = toRow(entry, sel.today);
    if (!row) {
      unreadable++;
      continue;
    }
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (row.date < sel.from || row.date > sel.to) continue;
    if (row.cancelled && !sel.includeCancelled) continue;
    if (!words.every((w) => fold(`${row.title} ${row.description ?? ""}`).includes(w))) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return {
    source: "Mojo Blues Bar (mojo.dk)",
    total: rows.length,
    // The calendar is of upcoming events, and may drop today's once it has begun.
    complete: sel.from > sel.today && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
