// Pure helpers that pair an event in the JSON-LD of Rört's "What's on" page with its card, and turn the pair
// into the command's row. Dates, times, status and the ticket offer come from the JSON-LD; the id, category,
// price line and booking link from the card.

export const VENUE = "Rört";
export const ADDRESS = "Thoravej 35, 2400 København NV";
const PAGE = "https://rort.dk/events/";

type Offer = { price?: number | string | null; url?: string | null; availability?: string | null };

export type LdEvent = {
  name?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  eventStatus?: string | null;
  description?: string | null;
  offers?: Offer | Offer[] | null;
};

export type Card = {
  ev: string | null;
  title: string | null;
  day: string | null;
  meta: string | null;
  tags: string[];
  price: string | null;
  book: string | null;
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
  category: string | null;
  summary: string | null;
  priceDKK: number | null;
  priceText: string | null;
  free: boolean | null;
  soldOut: boolean;
  cancelled: boolean;
  url: string;
  ticketUrl: string | null;
  description: string | null;
};

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** A JSON-LD date (`2026-12-12T10:00:00+01:00`, or a bare `2027-01-16`) as a date and time in Copenhagen; null when it is neither. */
export function copenhagen(stamp: string | null | undefined): { date: string; time: string | null } | null {
  if (!stamp) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(stamp)) return isRealDate(stamp) ? { date: stamp, time: null } : null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:?\d{2})$/.test(stamp)) return null;
  const at = new Date(stamp);
  if (Number.isNaN(at.getTime())) return null;
  const local = at.toLocaleString("sv-SE", { timeZone: "Europe/Copenhagen" });
  return { date: local.slice(0, 10), time: local.slice(11, 16) };
}

const collapse = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
// WordPress may curl a dash or a quote in one place and not the other
const plain = (s: string) => collapse(s).toLowerCase().replace(/[‐-―]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
const same = (a: string, b: string) => plain(a) === plain(b);
const offersOf = (o: LdEvent["offers"]): Offer[] => (Array.isArray(o) ? o : o ? [o] : []);
const webLink = (href: string | null | undefined): string | null => (href && /^https?:\/\//i.test(href) ? href : null);

/** The amount in kroner a price line ends on ("Members free / 175 DKK", "4,076 / 4,795 DKK": the non-member price); null without one. */
export function lastAmount(text: string | null): number | null {
  if (!text || !/dkk|kr/i.test(text)) return null;
  const amounts = [...text.matchAll(/\d{1,3}(?:,\d{3})+|\d+/g)].map((m) => Number(m[0].replace(/,/g, "")));
  return amounts.length ? amounts[amounts.length - 1]! : null;
}

/** One event and its card as a row; null when the event has no name or no readable start. */
export function toRow(e: LdEvent, card: Card): Row | null {
  const title = collapse(e.name);
  const start = copenhagen(e.startDate);
  const id = collapse(card.ev);
  if (!title || !start || !id) return null;
  const end = copenhagen(e.endDate);
  const offers = offersOf(e.offers);
  const offerPrice = offers.map((o) => (o.price === null || o.price === undefined || o.price === "" ? NaN : Number(o.price))).find((n) => Number.isFinite(n) && n >= 0);
  const priceText = collapse(card.price) || null;
  const priceDKK = offerPrice ?? lastAmount(priceText);
  return {
    id,
    title,
    date: start.date,
    time: start.time,
    endDate: end?.date ?? null,
    endTime: end?.time ?? null,
    venue: VENUE,
    address: ADDRESS,
    area: "cph",
    category: collapse(card.tags[0]) || null,
    summary: collapse(card.meta) || null,
    priceDKK,
    priceText,
    // "Free · members only" is not free to the public
    free: priceText && /^free\b/i.test(priceText) && !/members only/i.test(priceText) ? true : priceDKK !== null && priceDKK > 0 ? false : null,
    soldOut: offers.some((o) => /SoldOut$/i.test(o.availability ?? "")),
    cancelled: /Event(Cancelled|Postponed)$/i.test(e.eventStatus ?? ""),
    url: `${PAGE}#rwo-e-${id}`,
    ticketUrl: offers.map((o) => webLink(o.url)).find(Boolean) ?? webLink(card.book),
    description: collapse(e.description) || null,
  };
}

/**
 * Pairs each JSON-LD event with the first unused card of the same title on the same day of the month, in page
 * order. Events and cards left without a partner, and pairs that make no row, are counted as unreadable.
 */
export function pairRows(events: readonly LdEvent[], cards: readonly Card[]): { rows: Row[]; unreadable: number } {
  const used = new Set<number>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const e of events) {
    const day = copenhagen(e.startDate)?.date.slice(8);
    const i = cards.findIndex((c, k) => !used.has(k) && day !== undefined && Number(c.day) === Number(day) && same(c.title ?? "", e.name ?? ""));
    const row = i >= 0 ? toRow(e, cards[i]!) : null;
    if (!row) {
      unreadable++;
      continue;
    }
    used.add(i);
    rows.push(row);
  }
  unreadable += cards.length - used.size;
  return { rows, unreadable };
}

export type Selection = { today: string; from: string; to: string; includeCancelled: boolean; limit: number };

export function selectEvents(events: readonly LdEvent[], cards: readonly Card[], sel: Selection) {
  const { rows: all, unreadable } = pairRows(events, cards);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let oldest: string | null = null;
  for (const row of all) {
    if (oldest === null || row.date < oldest) oldest = row.date;
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (row.date < sel.from || row.date > sel.to) continue;
    if (row.cancelled && !sel.includeCancelled) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  // The page keeps this month's past events, not older ones, so a search reaching before them may miss some.
  const reachesBack = oldest !== null && sel.from < oldest && sel.from < sel.today;
  return {
    source: "Rört (rort.dk)",
    total: rows.length,
    complete: unreadable === 0 && !reachesBack && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
