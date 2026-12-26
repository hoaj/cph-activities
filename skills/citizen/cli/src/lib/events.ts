// Pure helpers that turn a card of Citizen's upcoming-events page into the command's row.

export const ORIGIN = "https://citizencph.dk";
export const VENUE = "Citizen";
export const ADDRESS = "Valkendorfsgade 22, 1151 København K";

export type Card = {
  title: string | null;
  when: string | null;
  price: string | null;
  link: string | null;
  book: string | null;
  text: string | null;
  bookDisabled: string | null;
};

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  venue: string;
  address: string;
  area: "kbh";
  priceDKK: number | null;
  priceText: string | null;
  soldOut: boolean;
  cancelled: false;
  description: null;
  url: string;
  ticketUrl: string | null;
};

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const MONTHS = ["jan", "feb", "mar", "apr", "ma", "jun", "jul", "aug", "sep", "o", "nov", "dec"];
/** `december`, `dec`, `maj`, `may`, `okt`, `oct` as 1–12; null for anything else. */
const monthOf = (word: string): number | null => {
  const w = word.toLowerCase();
  const i = w === "maj" || w === "may" ? 4 : w === "okt" || w === "oct" ? 9 : MONTHS.findIndex((m) => m.length === 3 && w.startsWith(m));
  return i === -1 ? null : i + 1;
};

/**
 * The day in a card's date line, `ons. den 16. december 2026 · 18.00 – 21.00` or, without a year,
 * `31. dec. 21.00 – 1. jan. 04.00`: then the year that puts it on or after a week before `today`
 * (the page lists only coming showings). Null when the line names no day.
 */
export function dateOf(text: string | null, today: string): string | null {
  const m = /(?<!\d)(\d{1,2})\.\s*(\p{L}+)\.?(?:\s+(\d{4})(?!\d))?/u.exec(text ?? "");
  const month = m ? monthOf(m[2]!) : null;
  if (!m || !month) return null;
  const md = `${String(month).padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  let year = m[3] ? Number(m[3]) : Number(today.slice(0, 4));
  const weekAgo = new Date(Date.parse(`${today}T12:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);
  if (!m[3] && `${year}-${md}` < weekAgo) year++;
  const iso = `${year}-${md}`;
  return isRealDate(iso) ? iso : null;
}

const slug = (s: string) =>
  s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** The start in `ons. den 16. december 2026 · 18.00 – 21.00` or `31. dec. 21.00 – 1. jan. 04.00`: the first clock, as 18:00. */
export function timeOf(text: string | null): string | null {
  const m = /(?<![\d.])(\d{1,2})[.:](\d{2})(?!\d)/.exec(text ?? "");
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return `${m[1]!.padStart(2, "0")}:${m[2]}`;
}

/** `Fra 75 kr.` (the cheapest ticket): 75, and the text as shown. */
export function priceOf(text: string | null): { priceDKK: number | null; priceText: string | null } {
  const shown = text?.replace(/\s+/g, " ").trim() || null;
  if (!shown) return { priceDKK: null, priceText: null };
  const m = /(\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?\s*(?:kr\.?|dkk)/i.exec(shown);
  return { priceDKK: m ? Number(m[1]!.replace(/\./g, "")) : null, priceText: shown };
}

/**
 * A card as a row; null for a card without a title or a day, which the command counts as unreadable.
 * The Book link names the showing and its day; a card without one (a sold-out showing may show a
 * plain «Udsolgt») takes its day from its date line and its id from the show, the day and the start.
 */
export function toRow(card: Card, today: string): Row | null {
  const title = card.title?.trim() ?? "";
  const book = card.book ? new URL(card.book, ORIGIN) : null;
  const linked = book?.searchParams.get("from") ?? "";
  const fromLink = book?.searchParams.get("eventId") && /^\d{4}-\d{2}-\d{2}$/.test(linked) && isRealDate(linked);
  const date = fromLink ? linked : dateOf(card.when, today);
  if (!title || !date) return null;
  const time = timeOf(card.when);
  const show = card.link ? /\/experience\/([^/?#]+)/.exec(card.link)?.[1] : undefined;
  const rest = (card.text ?? "").split(title).join(" ");
  return {
    id: fromLink ? book!.searchParams.get("eventId")! : `${show ?? slug(title)}:${date}:${(time ?? "").replace(":", "")}`,
    title,
    date,
    time,
    venue: VENUE,
    address: ADDRESS,
    area: "kbh",
    ...priceOf(card.price),
    // The Book control is the page's only sign of a full showing: disabled, or worded otherwise.
    soldOut: card.bookDisabled === "true" || /udsolgt|sold out|fuldt booket/i.test(rest),
    cancelled: false,
    description: null,
    url: card.link ? new URL(card.link, ORIGIN).href : `${ORIGIN}/upcoming-events`,
    ticketUrl: fromLink ? book!.href : null,
  };
}

export type Selection = { today: string; from: string; to: string; limit: number };

export function selectEvents(cards: readonly Card[], sel: Selection) {
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  let last = "";
  for (const card of cards) {
    const row = toRow(card, sel.today);
    if (!row) {
      unreadable++;
      continue;
    }
    if (row.date > last) last = row.date;
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (row.date < sel.from || row.date > sel.to) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  // The page lists only coming showings and may drop one once it has started, so a period that takes
  // in today or earlier may miss some. It reaches about half a year ahead: past its last showing it
  // cannot tell an empty day from one it does not list yet.
  const reachesPast = sel.from <= sel.today;
  const pastTheList = last === "" || sel.to > last;
  return {
    source: "Citizen (citizencph.dk)",
    total: rows.length,
    complete: unreadable === 0 && !reachesPast && !pastTheList && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
