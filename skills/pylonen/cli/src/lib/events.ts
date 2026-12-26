// Pure helpers for Pylonen's events: the list's rows, an event page's details, prices and the period asked for.

export const VENUE = "Pylonen";
/** Under Langebro, on the Christianshavn side; the site's own header names the street. */
export const ADDRESS = "Christians Brygge 31, 1219 København K";

export type Item = { link: string | null; start: string | null; title: string | null };
export type EventPage = {
  title: string;
  details: { label: string | null; value: string | null; times: (string | null)[] }[];
  description: string[] | null;
  links: { text: string[] | null; href: string | null }[];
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
  area: "kbh";
  organiser: string | null;
  price: string | null;
  priceMinDKK: number | null;
  priceMaxDKK: number | null;
  free: boolean | null;
  soldOut: null;
  cancelled: boolean;
  url: string;
  ticketUrl: string | null;
  description: string | null;
  /** false when the event's own page could not be read: the row has only what the list gives. */
  detailsRead: boolean;
};

/** `xmas-for-haters` from `https://pylonen.horse/events/xmas-for-haters/`; null for any other link. */
export function slugOf(link: string | null | undefined): string | null {
  const m = /\/events\/([^/?#]+)\/?(?:[?#].*)?$/.exec(link ?? "");
  return m ? decodeURIComponent(m[1]!) : null;
}

export const isRealDate = (s: string): boolean => {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

/** The calendar day after `date`. */
export function nextDay(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

const CANCELLED = /(?<!\p{L})(?:aflyst|cancel+ed|postponed|udsat)(?!\p{L})/iu;

/** A row from the list: its date and start from `<time datetime="2026-12-19T21:00:00">`, Copenhagen time as the page shows it. */
export function toRow(item: Item, origin: string): Row | null {
  const id = slugOf(item.link);
  const m = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}):(\d{2}))?/.exec(item.start ?? "");
  const title = item.title?.trim();
  if (!id || !m || !isRealDate(m[1]!) || !title) return null;
  // The list writes T00:00:00 for an event with no time: midnight there is unknown, and the event's page tells.
  const time = m[2] && `${m[2]}:${m[3]}` !== "00:00" ? `${m[2]}:${m[3]}` : null;
  return {
    id: `${id}:${m[1]}`, title, date: m[1]!, time, endDate: null, endTime: null, venue: VENUE, address: ADDRESS, area: "kbh",
    organiser: null, price: null, priceMinDKK: null, priceMaxDKK: null, free: null, soldOut: null, cancelled: CANCELLED.test(title),
    url: new URL(`/events/${encodeURIComponent(id)}/`, origin).href, ticketUrl: null, description: null, detailsRead: false,
  };
}

const AMOUNT = String.raw`(\d{1,3}(?:[.,]\d{3})+|\d+)(?:,\d{1,2})?`;
const AMOUNT_AFTER = new RegExp(String.raw`(?<![\w.,])${AMOUNT}\s*(?:DKK\b|kr\b\.?|,-)`, "gi");
const AMOUNT_BEFORE = new RegExp(String.raw`(?:DKK|kr\.?)\s*${AMOUNT}(?![\d])`, "gi");
/** `50-100 kr.` or `DKK 50–100`: both ends are kroner. */
const RANGE = new RegExp(String.raw`(?:(?:DKK|kr\.?)\s*${AMOUNT}\s*[-–]\s*${AMOUNT}(?![\d])|(?<![\w.,])${AMOUNT}\s*[-–]\s*${AMOUNT}\s*(?:DKK\b|kr\b\.?|,-))`, "gi");
const FREE = /(?<!\p{L})(?:free|gratis|fri entr[eé])(?!\p{L})/iu;

export type Price = { price: string | null; priceMinDKK: number | null; priceMaxDKK: number | null; free: boolean | null };

/** The price from the Entrance line. Only amounts marked as kroner count; free only when it says so and names no amount. */
export function priceOf(entrance: string | null | undefined): Price {
  const price = entrance?.trim() || null;
  if (!price) return { price: null, priceMinDKK: null, priceMaxDKK: null, free: null };
  const kroner = (s: string | undefined) => (s === undefined ? NaN : Number(s.replace(/[.,]/g, "")));
  const amounts = [
    ...[...price.matchAll(RANGE)].flatMap((m) => m.slice(1, 5).map(kroner)),
    ...[...price.matchAll(AMOUNT_AFTER), ...price.matchAll(AMOUNT_BEFORE)].map((m) => kroner(m[1])),
  ].filter(Number.isFinite);
  if (amounts.length) return { price, priceMinDKK: Math.min(...amounts), priceMaxDKK: Math.max(...amounts), free: false };
  if (FREE.test(price)) return { price, priceMinDKK: 0, priceMaxDKK: 0, free: true };
  return { price, priceMinDKK: null, priceMaxDKK: null, free: null };
}

const hhmm = (s: string | null | undefined): string | null => (/^([01]\d|2[0-3]):[0-5]\d$/.test(s ?? "") ? s! : null);
const detail = (page: EventPage, label: string) => page.details.find((d) => d.label?.trim().toLowerCase() === label);
const TICKET = /ticket|billet/i;

/** The row with what its page adds: the start (the page's Time line decides; empty is unknown), the end (the next day when it is not after the start), organiser, entrance, text and ticket link. */
export function withPage(row: Row, page: EventPage): Row {
  const times = detail(page, "time")?.times ?? [];
  const time = hhmm(times[0]);
  const endTime = time ? hhmm(times[1]) : null;
  const ticket = page.links.find((l) => l.href && TICKET.test((l.text ?? []).join(" ")));
  const description = (page.description ?? []).join("\n").trim() || null;
  return {
    ...row,
    time,
    endTime,
    endDate: endTime ? (endTime <= time! ? nextDay(row.date) : row.date) : null,
    organiser: detail(page, "organiser")?.value?.trim() || null,
    ...priceOf(detail(page, "entrance")?.value),
    ticketUrl: ticket?.href ?? null,
    description,
    cancelled: row.cancelled || CANCELLED.test(page.title),
    detailsRead: true,
  };
}

/** The rows starting from `from` to `to`, soonest first; cancelled ones only when asked. */
export function selectRows(rows: Row[], o: { from: string; to: string; includeCancelled: boolean }): Row[] {
  return rows
    .filter((r) => r.date >= o.from && r.date <= o.to && (o.includeCancelled || !r.cancelled))
    .sort((a, b) => (a.date + (a.time ?? "")).localeCompare(b.date + (b.time ?? "")));
}
