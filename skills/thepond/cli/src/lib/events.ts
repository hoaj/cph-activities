// Pure helpers that turn a card on The Pond's events page into the command's row. The excerpt is free
// text: a price is read only when it states one unambiguously, else it is null.

export const VENUE = "The Pond";
export const ADDRESS = "Poppelgade 6, 2200 København N";
const ORIGIN = "https://www.thepondcph.com";

export type Card = {
  href: string | null;
  title: string | null;
  calendarLink: string | null;
  dates: (string | null)[];
  clocks: (string | null)[];
  lines: string[] | null;
  links: (string | null)[];
};

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  endDate: string | null;
  endTime: string | null;
  venue: string;
  address: string;
  area: "cph";
  priceMinDKK: number | null;
  priceMaxDKK: number | null;
  free: boolean | null;
  priceText: string | null;
  soldOut: true | null;
  cancelled: boolean;
  url: string;
  ticketUrl: string | null;
  description: string | null;
};

const pad = (n: number) => String(n).padStart(2, "0");

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const nextDay = (iso: string): string => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

/** `20261211T160000Z` as a date and time in Copenhagen; null when it is no real moment. */
function copenhagen(stamp: string): { date: string; time: string } | null {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(stamp);
  if (!m) return null;
  const at = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!));
  if (Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== `${m[1]}-${m[2]}-${m[3]}`) return null;
  const local = at.toLocaleString("sv-SE", { timeZone: "Europe/Copenhagen" });
  return { date: local.slice(0, 10), time: local.slice(11, 16) };
}

/** A shown clock: `5:00 PM`, `17:00` or `17.00`; null for anything else. */
export function clockOf(text: string | null): string | null {
  const m = /^(\d{1,2})[:.](\d{2})(?:\s*([ap])\.?m\.?)?$/i.exec((text ?? "").replace(/\s+/g, " ").trim());
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = Number(m[2]);
  if (minute > 59) return null;
  if (m[3]) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (m[3].toLowerCase() === "p" ? 12 : 0);
  }
  return hour > 23 ? null : `${pad(hour)}:${pad(minute)}`;
}

export type Schedule = { date: string; time: string | null; endDate: string | null; endTime: string | null };

/**
 * When the event is, in Copenhagen time. The card's calendar link holds start and end in UTC, in no
 * language's format, so it comes first; without it, the dates and clocks the card shows.
 */
export function scheduleOf(card: Pick<Card, "calendarLink" | "dates" | "clocks">): Schedule | null {
  const stamps = /dates=(\d{8}T\d{6}Z)(?:\/|%2F)(\d{8}T\d{6}Z)/i.exec(card.calendarLink ?? "");
  if (stamps) {
    const start = copenhagen(stamps[1]!);
    const end = copenhagen(stamps[2]!);
    if (start && end) return { date: start.date, time: start.time, endDate: end.date, endTime: end.time };
  }
  const dates = card.dates.filter((d): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d) && isRealDate(d));
  const date = dates[0];
  if (!date) return null;
  const clocks = card.clocks.map(clockOf);
  const time = clocks[0] ?? null;
  const endTime = clocks.length > 1 ? (clocks.at(-1) ?? null) : null;
  if (!endTime) return { date, time, endDate: null, endTime: null };
  // One date shown and an end at or before the start: the event runs past midnight.
  const endDate = dates.length > 1 ? dates.at(-1)! : time && endTime <= time ? nextDay(date) : date;
  return { date, time, endDate, endTime };
}

const AMOUNT = /(?<![\w.:,-])(\d{1,4})\s*(?:kr\b\.?(?:,-)?|DKK\b|,-)/gi;
const FREE = /(?<!\p{L})(?:free (?:entry|entrance|admission|event|of charge)|entry is free|admission is free|fri entr[eé]|gratis)(?!\p{L})/iu;
// A free hour or a free first drink leaves the rest unknown.
const FREE_PART = /\b(?:before|until|after|first|drinks?|coffee|tea|snacks?)\b|\d{1,2}[:.]\d{2}/i;

export type Price = { priceMinDKK: number | null; priceMaxDKK: number | null; free: boolean | null; priceText: string | null };

/** The price the excerpt states: amounts in kroner, or that the event is free. Else every value is null. */
export function priceOf(lines: readonly string[]): Price {
  const kept: string[] = [];
  const amounts: number[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    const found = [...line.matchAll(AMOUNT)].map((m) => Number(m[1]));
    if (found.length > 0) {
      amounts.push(...found);
      kept.push(line);
    } else if (FREE.test(line)) kept.push(line);
  }
  const priceText = kept.length > 0 ? kept.join("; ") : null;
  if (amounts.length > 0) return { priceMinDKK: Math.min(...amounts), priceMaxDKK: Math.max(...amounts), free: false, priceText };
  if (priceText && !kept.some((l) => FREE_PART.test(l))) return { priceMinDKK: 0, priceMaxDKK: 0, free: true, priceText };
  return { priceMinDKK: null, priceMaxDKK: null, free: null, priceText };
}

const STATUS_PREFIX = /^(?:cancell?ed|aflyst|postponed|udskudt)\b/i;
const SOLD_OUT = /^(?:sold[\s-]?out|fully booked|udsolgt)\b|[-–—:(\[|]\s*(?:sold[\s-]?out|fully booked|udsolgt)[\s!.)\]]*$/i;
const SOLD_OUT_LINE = /^(?:sold[\s-]?out|fully booked|udsolgt)[\s!.]*$/i;

export const isCancelled = (title: string): boolean => STATUS_PREFIX.test(title.trim());

/** True only when the title or a line of its own says so. */
export const soldOutOf = (title: string, lines: readonly string[]): true | null =>
  SOLD_OUT.test(title.trim()) || lines.some((l) => SOLD_OUT_LINE.test(l.trim())) ? true : null;

const TICKET_HOST = /(?:^|\.)(?:billetto\.[a-z]+|tix\.dk|place2book\.com|eventbrite\.[a-z.]+|ticketmaster\.[a-z.]+)$/i;

/** The link to a ticket seller, as a string. This CLI never opens it. */
export function ticketUrlOf(links: readonly (string | null)[]): string | null {
  for (const href of links) {
    if (!href) continue;
    try {
      const u = new URL(href);
      if ((u.protocol === "https:" || u.protocol === "http:") && TICKET_HOST.test(u.hostname)) return href;
    } catch {
      // A relative or broken link is no ticket link.
    }
  }
  return null;
}

/** The event's own page as a clean URL and its id (the path under /upcoming-events/); null for any other link. */
export function pageOf(href: string | null): { id: string; url: string } | null {
  if (!href) return null;
  try {
    const u = new URL(href, ORIGIN);
    if (u.origin !== ORIGIN) return null;
    const m = /^\/upcoming-events\/(.+?)\/?$/.exec(u.pathname);
    return m ? { id: m[1]!, url: `${ORIGIN}${u.pathname}` } : null;
  } catch {
    return null;
  }
}

/** One card as a row; null for a card with no title, link or date, which the command counts as unreadable. */
export function toRow(card: Card): Row | null {
  const title = card.title?.trim();
  const page = pageOf(card.href);
  const schedule = scheduleOf(card);
  if (!title || !page || !schedule) return null;
  const lines = card.lines ?? [];
  return {
    id: page.id,
    title,
    ...schedule,
    venue: VENUE,
    address: ADDRESS,
    area: "cph",
    ...priceOf(lines),
    soldOut: soldOutOf(title, lines),
    cancelled: isCancelled(title),
    url: page.url,
    ticketUrl: ticketUrlOf(card.links),
    description: lines.length > 0 ? lines.join(" ") : null,
  };
}

export type Selection = { today: string; from: string; to: string; includeCancelled: boolean; limit: number };

export function selectEvents(cards: readonly Card[], sel: Selection) {
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  let oldest: string | null = null;
  for (const card of cards) {
    const row = toRow(card);
    if (!row) {
      unreadable++;
      continue;
    }
    if (oldest === null || row.date < oldest) oldest = row.date;
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (row.date < sel.from || row.date > sel.to) continue;
    if (row.cancelled && !sel.includeCancelled) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  // The page keeps only its latest past events, so a search reaching before them may miss some.
  const reachesBack = oldest !== null && sel.from < oldest && sel.from < sel.today;
  return {
    source: "The Pond (thepondcph.com)",
    total: rows.length,
    complete: unreadable === 0 && !reachesBack && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
