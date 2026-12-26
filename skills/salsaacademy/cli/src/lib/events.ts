// Pure helpers that turn a card on Copenhagen Salsa Academy's calendar page into the command's row.
// Prices and the address are free text: a value is read only when the text states it, else the
// price is null and the address is the school's own, or none for an evening the title puts elsewhere.

export const VENUE = "Copenhagen Salsa Academy";
export const ADDRESS = "Kastanie Allé 20, 1. sal, 2720 Vanløse";
const ORIGIN = "https://copenhagensalsaacademy.dk";
export const CALENDAR_URL = `${ORIGIN}/events-kalender/`;
/**
 * A calendar page with this many cards may be cut: it showed 10 cards while the site held 12 coming events (2026-12-11).
 * The page built anew on 2026-12-16 showed 16 cards over four months, with no cap to be seen, so 10 is kept as the bound.
 */
export const PAGE_CAP = 10;

/** One month heading or card on the calendar page, in page order (the Contract's `entries`). */
export type Entry = {
  kind: string | null;
  text: string | null;
  day: string | null;
  month: string | null;
  title: string | null;
  when: string | null;
  lines: string[] | null;
  notes: string[];
  ticketHref: string | null;
};

/** A card with the month heading above it ("december 2026"), null when none is. */
export type Card = {
  heading: string | null;
  day: string | null;
  month: string | null;
  title: string | null;
  when: string | null;
  lines: string[] | null;
  notes: string[];
  ticketHref: string | null;
};

const isHeading = (e: Entry) => /(?:^|\s)cA-m(?:\s|$)/.test(e.kind ?? "");

/** The cards, each with the month heading it sits under. */
export function cardsOf(entries: readonly Entry[]): Card[] {
  const cards: Card[] = [];
  let heading: string | null = null;
  for (const e of entries) {
    if (isHeading(e)) heading = e.text;
    else cards.push({ heading, day: e.day, month: e.month, title: e.title, when: e.when, lines: e.lines, notes: e.notes, ticketHref: e.ticketHref });
  }
  return cards;
}

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  venue: string;
  address: string | null;
  area: "kbh";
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

const MONTHS = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];

/**
 * The card's date from its day ("19"), its month ("dec") and the heading above it ("december 2026"); null when it is
 * no real date, or the card's month is not the heading's.
 */
export function dateOf(heading: string | null, day: string | null, month: string | null): string | null {
  const h = /^(\p{L}+)\s+(\d{4})$/u.exec((heading ?? "").trim());
  const d = /^\d{1,2}$/.exec((day ?? "").trim());
  const abbr = (month ?? "").trim().toLowerCase().replace(/\.$/, "");
  if (!h || !d || abbr.length < 3) return null;
  const index = MONTHS.indexOf(h[1]!.toLowerCase());
  if (index === -1 || !MONTHS[index]!.startsWith(abbr)) return null;
  const date = `${h[2]}-${pad(index + 1)}-${pad(Number(d[0]))}`;
  return isRealDate(date) ? date : null;
}

/** The start in "Lørdag · kl. 19:30–00:30": the first clock, as 19:30; null without one. */
export function timeOf(text: string | null): string | null {
  const m = /(?<![\d.:])(\d{1,2})[:.](\d{2})(?!\d)/.exec(text ?? "");
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return `${pad(Number(m[1]))}:${m[2]}`;
}

/** The card's lines with each programme note set off from the line it runs into: "…Camila Viancos (Letøvet niveau)". */
export function linesOf(lines: readonly string[], notes: readonly string[]): string[] {
  const left = [...notes];
  return lines.map((line) => {
    const note = left[0];
    if (!note || !line.endsWith(note)) return line;
    left.shift();
    return line === note ? line : `${line.slice(0, -note.length).trim()} (${note})`;
  });
}

// An amount in kroner: "70,- kr", "195,- kr.", "50 DKK". A clock (`20:30`) or a bare number is no amount.
const AMOUNT = /(?<![\d:.,])(\d{1,4})\s*(?:,-|,00)?\s*(?:kr\b|dkk\b)/gi;
// What follows an amount that is no entry price of its own: "+ 20,- kr. per extra child".
const NOT_ENTRY = /^[^;]{0,12}(?:per|pr\.?)\s+(?:extra|ekstra)/i;
const MAX_PRICE_LINE = 160;
// Free entry, or a line that says only "gratis": a part of the evening that is free ("Introtime i salsa for begyndere – gratis") is no entry price.
const FREE = /(?<!\p{L})(?:free (?:entry|entrance|admission)|fri entr[eé]|gratis (?:entr[eé]|adgang))(?!\p{L})|^(?:entr[eé]|entrance|admission|adgang|price|pris)\s*:\s*(?:free|gratis)(?!\p{L})|^(?:free|gratis)[\s!.]*$/iu;
const bullet = (line: string) => line.replace(/^[\s★✫•\-–ℹ︎︎️]+/u, "").trim();

/** Every entry amount a line states in kroner. */
export function amountsIn(line: string): number[] {
  const out: number[] = [];
  for (const m of line.matchAll(AMOUNT)) {
    if (NOT_ENTRY.test(line.slice(m.index! + m[0].length))) continue;
    out.push(Number(m[1]));
  }
  return out;
}

export type Price = { priceMinDKK: number | null; priceMaxDKK: number | null; free: boolean | null; priceText: string | null };

/** The entry price from the card's lines: online, door and party-only tiers become a min and a max. */
export function priceOf(lines: readonly string[]): Price {
  const kept: string[] = [];
  const amounts: number[] = [];
  for (const raw of lines) {
    const line = bullet(raw);
    if (line.length > MAX_PRICE_LINE) continue;
    const found = amountsIn(line);
    if (found.length === 0) continue;
    amounts.push(...found);
    kept.push(line);
  }
  if (amounts.length > 0) return { priceMinDKK: Math.min(...amounts), priceMaxDKK: Math.max(...amounts), free: false, priceText: kept.join("; ") };
  const free = lines.map(bullet).find((l) => l.length <= MAX_PRICE_LINE && FREE.test(l));
  if (free) return { priceMinDKK: 0, priceMaxDKK: 0, free: true, priceText: free };
  return { priceMinDKK: null, priceMaxDKK: null, free: null, priceText: null };
}

const ADDRESS_LINE = /^(?:address|adresse)\s*:\s*(.+)$/i;

/** The address the card's own "Address:" line gives, floor notes in brackets left out; else the fallback (the school's). */
export function addressOf(lines: readonly string[], fallback: string | null = ADDRESS): string | null {
  for (const raw of lines) {
    const m = ADDRESS_LINE.exec(bullet(raw));
    if (!m) continue;
    const text = m[1]!.replace(/\([^)]*\)/g, " ").replace(/\s+,/g, ",").replace(/\s+/g, " ").replace(/[\s.]+$/, "").trim();
    if (text) return text;
  }
  return fallback;
}

/** The place a title puts the evening at, after "@": "Palladium Salsa Night @ Folketeatret"; null at the school. */
export function placeOf(title: string): string | null {
  const m = /\s@\s*(.+)$/.exec(title);
  return m ? m[1]!.replace(/[^\p{L}\d)]+$/u, "").trim() || null : null;
}

const letters = (title: string) => title.replace(/^[^\p{L}\d]+/u, "");
const CANCELLED = /^(?:cancell?ed|aflyst|postponed|udskudt)(?!\p{L})/iu;
const SOLD_OUT = /^(?:sold[\s-]?out|udsolgt)(?!\p{L})|[-–—:(\[|]\s*(?:sold[\s-]?out|udsolgt)[\s!.)\]]*$/iu;
const SOLD_OUT_LINE = /^(?:sold[\s-]?out|udsolgt)[\s!.]*$/i;

export const isCancelled = (title: string): boolean => CANCELLED.test(letters(title));

/** True only when the title or a line of its own says so. */
export const soldOutOf = (title: string, lines: readonly string[]): true | null =>
  SOLD_OUT.test(letters(title)) || lines.some((l) => SOLD_OUT_LINE.test(bullet(l))) ? true : null;

const slug = (s: string) =>
  s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** The card's id, from what identifies it: the page shows no id of its own, and its ticket link is shared by every matinée. */
export const idOf = (date: string, time: string | null, title: string): string =>
  `${date}-${(time ?? "").replace(":", "")}-${slug(title)}`.replace(/--+/g, "-");

/** The ticket link as an absolute URL. This CLI never opens it. */
export function ticketUrlOf(href: string | null): string | null {
  if (!href) return null;
  try {
    const u = new URL(href, ORIGIN);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
}

/** One card as a row; null for a card with no title or date, which the command counts as unreadable. */
export function toRow(card: Card): Row | null {
  const title = card.title?.trim();
  const date = dateOf(card.heading, card.day, card.month);
  if (!title || !date) return null;
  const time = timeOf(card.when);
  const lines = linesOf(card.lines ?? [], card.notes);
  const place = placeOf(title);
  return {
    id: idOf(date, time, title),
    title,
    date,
    time,
    venue: place ?? VENUE,
    address: addressOf(lines, place ? null : ADDRESS),
    area: "kbh",
    ...priceOf(lines),
    soldOut: soldOutOf(title, lines),
    cancelled: isCancelled(title),
    url: CALENDAR_URL,
    ticketUrl: ticketUrlOf(card.ticketHref),
    description: lines.length > 0 ? lines.join("\n") : null,
  };
}

const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

export type Selection = {
  today: string;
  from: string;
  to: string;
  query?: string;
  includeCancelled: boolean;
  limit: number;
};

export function selectEvents(cards: readonly Card[], sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  let last: string | null = null;
  for (const card of cards) {
    const row = toRow(card);
    if (!row) {
      unreadable++;
      continue;
    }
    if (last === null || row.date > last) last = row.date;
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (row.date < sel.from || row.date > sel.to) continue;
    if (row.cancelled && !sel.includeCancelled) continue;
    if (words.length > 0 && !words.every((w) => fold(row.title).includes(w))) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  // The page shows only coming events, and may drop one once it has started: a period from today or
  // earlier may miss some. It shows at most PAGE_CAP of them: a full page may miss some after its last date.
  const reachesToday = sel.from <= sel.today;
  const cut = cards.length >= PAGE_CAP && (last === null || sel.to > last);
  return {
    source: "Copenhagen Salsa Academy (copenhagensalsaacademy.dk)",
    total: rows.length,
    complete: unreadable === 0 && !reachesToday && !cut && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
