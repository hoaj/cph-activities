// Pure helpers that turn a card on Parken's calendar page into the command's row.

export const VENUE = "Parken";
export const ADDRESS = "Per Henrik Lings Allé 2, 2100 København Ø";
const ORIGIN = "https://www.parkenstadion.dk";

export type Card = { href: string | null; title: string | null; when: string | null };

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  venue: string;
  address: string;
  area: "cph";
  cancelled: boolean;
  url: string;
};

const pad = (n: number) => String(n).padStart(2, "0");

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** The card's `10/12/2026 18:45` (day/month/year, Copenhagen time; the clock may be missing); null for anything else. */
export function whenOf(text: string | null): { date: string; time: string | null } | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2})[:.](\d{2}))?$/.exec((text ?? "").replace(/\s+/g, " ").trim());
  if (!m) return null;
  const date = `${m[3]}-${pad(+m[2]!)}-${pad(+m[1]!)}`;
  if (!isRealDate(date)) return null;
  if (m[4] === undefined) return { date, time: null };
  const hour = +m[4];
  const minute = +m[5]!;
  return { date, time: hour > 23 || minute > 59 ? null : `${pad(hour)}:${pad(minute)}` };
}

/** One card as a row; null for a card with no title, event link or date, which the command counts as unreadable. */
export function toRow(card: Card): Row | null {
  const title = card.title?.replace(/\s+/g, " ").trim();
  const when = whenOf(card.when);
  if (!title || !when || !card.href) return null;
  const url = new URL(card.href, ORIGIN);
  const slug = /^\/begivenheder\/([^/]+)\/?$/.exec(url.pathname)?.[1];
  if (!slug) return null;
  return {
    id: slug,
    title,
    date: when.date,
    time: when.time,
    venue: VENUE,
    address: ADDRESS,
    area: "cph",
    cancelled: /\b(aflyst|udsat|cancelled|postponed)\b/i.test(title),
    url: url.href,
  };
}

export type Selection = { today: string; from: string; to: string; includeCancelled: boolean; limit: number };

/** The rows from `from` to `to`, soonest first, and whether they are all the site has for that period. */
export function selectEvents(cards: Card[], sel: Selection) {
  let unreadable = 0;
  const rows: Row[] = [];
  for (const card of cards) {
    const row = toRow(card);
    if (!row) {
      unreadable++;
      continue;
    }
    if (row.date < sel.from || row.date > sel.to) continue;
    if (row.cancelled && !sel.includeCancelled) continue;
    rows.push(row);
  }
  rows.sort((a, b) => (a.date + (a.time ?? "")).localeCompare(b.date + (b.time ?? "")));
  // The calendar may drop an event once it has begun, so a period that takes in today can lack one.
  const takesInToday = sel.from <= sel.today && sel.today <= sel.to;
  return {
    events: rows.slice(0, sel.limit),
    complete: unreadable === 0 && !takesInToday && rows.length <= sel.limit,
    unreadable,
  };
}
