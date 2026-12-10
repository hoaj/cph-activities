// Pure helpers that turn a card on Copenhagen Salsa Academy's calendar page into the command's row.
// Prices and the address are free text: a value is read only when the text states it, else the
// price is null and the address is the school's own.

export const VENUE = "Copenhagen Salsa Academy";
export const ADDRESS = "Kastanie Allé 20, 1. sal, 2720 Vanløse";
const ORIGIN = "https://copenhagensalsaacademy.dk";
export const CALENDAR_URL = `${ORIGIN}/events-kalender/`;
/** How many coming events the calendar page shows at most: 10 cards while the site held 12 coming events (2026-12-11). */
export const PAGE_CAP = 10;

export type Card = {
  toggleId: string | null;
  title: string | null;
  when: string | null;
  lines: string[] | null;
  ticketHref: string | null;
};

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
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

const MONTHS = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];

/** "12. december 2026 · kl. 19:15" as a date and a Copenhagen clock time; null when it is no real date. */
export function whenOf(text: string | null): { date: string; time: string | null } | null {
  const m = /^(\d{1,2})\.?\s+(\p{L}+)\s+(\d{4})(?:\s*·?\s*(?:kl\.?\s*)?(\d{1,2})[:.](\d{2}))?/iu.exec((text ?? "").replace(/\s+/g, " ").trim());
  if (!m) return null;
  const month = MONTHS.indexOf(m[2]!.toLowerCase());
  if (month === -1) return null;
  const date = `${m[3]}-${pad(month + 1)}-${pad(Number(m[1]))}`;
  if (!isRealDate(date)) return null;
  if (m[4] === undefined) return { date, time: null };
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  return { date, time: hour > 23 || minute > 59 ? null : `${pad(hour)}:${pad(minute)}` };
}

// An amount in kroner: "70,- kr", "195,- kr.", "50 DKK". A clock (`20:30`) or a bare number is no amount.
const AMOUNT = /(?<![\d:.,])(\d{1,4})\s*(?:,-|,00)?\s*(?:kr\b|dkk\b)/gi;
// What follows an amount that is no entry price of its own: "+ 20,- kr. per extra child".
const NOT_ENTRY = /^[^;]{0,12}(?:per|pr\.?)\s+(?:extra|ekstra)/i;
const MAX_PRICE_LINE = 160;
const FREE = /(?<!\p{L})(?:free (?:entry|entrance|admission)|fri entr[eé]|gratis(?: (?:entr[eé]|adgang))?)(?!\p{L})/iu;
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

/** The address the card's own "Address:" line gives, floor notes in brackets left out; else the school's. */
export function addressOf(lines: readonly string[]): string {
  for (const raw of lines) {
    const m = ADDRESS_LINE.exec(bullet(raw));
    if (!m) continue;
    const text = m[1]!.replace(/\([^)]*\)/g, " ").replace(/\s+,/g, ",").replace(/\s+/g, " ").replace(/[\s.]+$/, "").trim();
    if (text) return text;
  }
  return ADDRESS;
}

const letters = (title: string) => title.replace(/^[^\p{L}\d]+/u, "");
const CANCELLED = /^(?:cancell?ed|aflyst|postponed|udskudt)(?!\p{L})/iu;
const SOLD_OUT = /^(?:sold[\s-]?out|udsolgt)(?!\p{L})|[-–—:(\[|]\s*(?:sold[\s-]?out|udsolgt)[\s!.)\]]*$/iu;
const SOLD_OUT_LINE = /^(?:sold[\s-]?out|udsolgt)[\s!.]*$/i;

export const isCancelled = (title: string): boolean => CANCELLED.test(letters(title));

/** True only when the title or a line of its own says so. */
export const soldOutOf = (title: string, lines: readonly string[]): true | null =>
  SOLD_OUT.test(letters(title)) || lines.some((l) => SOLD_OUT_LINE.test(bullet(l))) ? true : null;

/** The card's id: the WordPress post id in its "read more" toggle (`csaev2326`); null without it. */
export const idOf = (toggleId: string | null): string | null => /^csaev(\d+)$/.exec(toggleId ?? "")?.[1] ?? null;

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

/** One card as a row; null for a card with no id, title or date, which the command counts as unreadable. */
export function toRow(card: Card): Row | null {
  const id = idOf(card.toggleId);
  const title = card.title?.trim();
  const when = whenOf(card.when);
  if (!id || !title || !when) return null;
  const lines = card.lines ?? [];
  return {
    id,
    title,
    date: when.date,
    time: when.time,
    venue: VENUE,
    address: addressOf(lines),
    area: "cph",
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
