// Pure helpers that turn a card on Bella Center's "Kommende events" page into the command's rows.

export const VENUE = "Bella Center Copenhagen";
export const ADDRESS = "Center Boulevard 5, 2300 København S";
export const PAGE = "https://bellacenter.dk/besoegende/kommende-events";
/** The filter button's label for events open to everyone; the others are trade events and congresses. */
export const PUBLIC = "Offentlige Events";

export type Card = { tags: string | null; dates: string[]; title: string | null; description: string | null; href: string | null };
export type Filter = { key: string | null; label: string | null };

export type Row = {
  id: string;
  title: string;
  date: string;
  time: null;
  firstDate: string;
  lastDate: string;
  venue: string;
  address: string;
  area: "kbh";
  cancelled: boolean;
  description: string | null;
  url: string;
};

/** One card, before it is split into days. */
export type Event = { slug: string; title: string; firstDate: string; lastDate: string; description: string | null; url: string; tags: string[] };

const pad = (n: number) => String(n).padStart(2, "0");

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** The card's `17-12-2026` (day-month-year) as YYYY-MM-DD; null for anything else. */
export function dateOf(text: string): string | null {
  const m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(text.trim());
  if (!m) return null;
  const date = `${m[3]}-${pad(+m[2]!)}-${pad(+m[1]!)}`;
  return isRealDate(date) ? date : null;
}

/** The tag key of the public events' filter button; null when no button has that label. */
export function publicKey(filters: Filter[]): string | null {
  const button = filters.find((f) => f.label?.replace(/\s+/g, " ").trim().toLowerCase() === PUBLIC.toLowerCase());
  return button?.key?.trim() || null;
}

const slugOf = (title: string) =>
  title
    .toLowerCase()
    .replace(/æ/g, "ae")
    .replace(/ø/g, "oe")
    .replace(/å/g, "aa")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** One card as an event; null for a card with no title or no readable first and last date, which the command counts as unreadable. */
export function toEvent(card: Card): Event | null {
  const title = card.title?.replace(/\s+/g, " ").trim();
  const firstDate = card.dates[0] === undefined ? null : dateOf(card.dates[0]);
  const lastDate = card.dates.length === 0 ? null : dateOf(card.dates.at(-1)!);
  if (!title || !firstDate || !lastDate || lastDate < firstDate) return null;
  let url = PAGE;
  try {
    if (card.href) url = new URL(card.href, PAGE).href;
  } catch {
    // An unreadable link: the events page itself stands in.
  }
  return {
    slug: `${slugOf(title)}-${firstDate}`,
    title,
    firstDate,
    lastDate,
    description: card.description?.replace(/\s+/g, " ").trim() || null,
    url,
    tags: (card.tags ?? "").split(/[\s,]+/).filter(Boolean),
  };
}

function addDay(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

export type Selection = { today: string; from: string; to: string; includeCancelled: boolean; includeTrade: boolean; limit: number };

/** One row per day of each event from `from` to `to`, soonest first, and whether they are all the site has for that period. */
export function selectEvents(cards: Card[], filters: Filter[], sel: Selection) {
  const key = publicKey(filters);
  let unreadable = 0;
  const rows: Row[] = [];
  for (const card of cards) {
    const event = toEvent(card);
    if (!event) {
      unreadable++;
      continue;
    }
    if (!sel.includeTrade && (key === null || !event.tags.includes(key))) continue;
    const cancelled = /\b(aflyst|udsat|cancelled|postponed)\b/i.test(event.title);
    if (cancelled && !sel.includeCancelled) continue;
    for (let date = event.firstDate < sel.from ? sel.from : event.firstDate; date <= event.lastDate && date <= sel.to; date = addDay(date)) {
      rows.push({
        id: `${event.slug}-${date}`,
        title: event.title,
        date,
        time: null,
        firstDate: event.firstDate,
        lastDate: event.lastDate,
        venue: VENUE,
        address: ADDRESS,
        area: "kbh",
        cancelled,
        description: event.description,
        url: event.url,
      });
    }
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
  // The page lists only coming events: it keeps one until its last day, but a period that takes in today or lies
  // before it can lack one that has ended.
  const reachesToday = sel.from <= sel.today;
  return {
    events: rows.slice(0, sel.limit),
    complete: unreadable === 0 && !reachesToday && rows.length <= sel.limit,
    unreadable,
  };
}
