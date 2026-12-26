// Pure helpers that turn an item of Rallys' events section into the command's row.

export const VENUE = "Rallys";
export const ADDRESS = "Mozartsvej 9, 2450 København SV";
export const LIST_URL = "https://rallys.dk/#scrollspyEvents";

export type Item = { title: string | null; cols: (string | null)[]; link: string | null };

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  venue: string;
  address: string | null;
  area: "kbh";
  priceDKK: number | null;
  free: boolean | null;
  priceText: string | null;
  soldOut: null;
  cancelled: false;
  description: string | null;
  url: string;
  ticketUrl: string | null;
};

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** `16-12-26` (day-month-year, as the page shows it) as 2026-12-16; null for anything else. */
export function dateOf(text: string): string | null {
  const m = /^(\d{2})-(\d{2})-(\d{2}|\d{4})$/.exec(text.trim());
  if (!m) return null;
  const iso = `${m[3]!.length === 2 ? `20${m[3]}` : m[3]}-${m[2]}-${m[1]}`;
  return isRealDate(iso) ? iso : null;
}

/** `Tid: 18:30` (or 18.30) as 18:30; null when the column states no clock. */
export function timeOf(text: string): string | null {
  const m = /(\d{1,2})[:.](\d{2})/.exec(text);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return `${m[1]!.padStart(2, "0")}:${m[2]}`;
}

/** `Pris : GRATIS`, `Pris : 125 Kr`: the amount, whether it is free, and the shown text. */
export function priceOf(text: string | null): { priceDKK: number | null; free: boolean | null; priceText: string | null } {
  const shown = text?.replace(/^pris\s*:\s*/i, "").trim() || null;
  if (!shown) return { priceDKK: null, free: null, priceText: null };
  if (/^(?:gratis|free|fri entr[eé])(?!\p{L})/iu.test(shown)) return { priceDKK: 0, free: true, priceText: shown };
  const m = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?\s*(?:kr\.?|dkk|,-)?/i.exec(shown);
  const amount = m ? Number(m[1]!.replace(/\./g, "")) : null;
  return { priceDKK: amount, free: amount === null ? null : amount === 0, priceText: shown };
}

const slug = (s: string) =>
  s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/**
 * One item as a row. `empty` for the empty li the list always ends with; null for an item with text
 * but no title or date, which the command counts as unreadable.
 */
export function toRow(item: Item): Row | null | "empty" {
  const cols = item.cols.map((c) => (c ?? "").trim());
  const title = item.title?.trim() ?? "";
  if (!title && cols.every((c) => !c)) return "empty";
  const date = cols.map(dateOf).find((d) => d !== null);
  if (!title || !date) return null;
  const timeCol = cols.find((c) => /^tid\s*:/i.test(c));
  const time = timeCol ? timeOf(timeCol) : null;
  // After the title come the text, the place and the price, in that order. The page's template always
  // writes the place, so it is the last column before the price; the text may be missing.
  const after = cols.slice(cols.indexOf(title) + 1);
  const priceAt = after.findIndex((c) => /^pris\s*:/i.test(c));
  const rest = (priceAt === -1 ? after : after.slice(0, priceAt)).filter(Boolean);
  const place = rest.at(-1) ?? null;
  const text = rest.slice(0, -1).join("\n") || null;
  const venue = place ?? VENUE;
  const atRallys = venue.toLowerCase() === VENUE.toLowerCase();
  const link = item.link?.trim() || null;
  const fbEvent = link ? /facebook\.com\/events\/(?:s\/[^/]+\/)?(\d+)/.exec(link) : null;
  return {
    // One Facebook event may span two days, each its own item: the date keeps their ids apart.
    id: fbEvent ? `${fbEvent[1]!}:${date}` : `${date}-${(time ?? "").replace(":", "")}-${slug(title)}`.replace(/--/g, "-"),
    title,
    date,
    time,
    venue,
    address: atRallys ? ADDRESS : null,
    area: "kbh",
    ...priceOf(priceAt === -1 ? null : after[priceAt]!),
    soldOut: null,
    cancelled: false,
    description: text,
    url: link && /^https?:\/\//.test(link) ? link : LIST_URL,
    ticketUrl: text ? (/https?:\/\/[^\s<>"')]+/.exec(text)?.[0]?.replace(/[.,;:]$/, "") ?? null) : null,
  };
}

export type Selection = { today: string; from: string; to: string; includeCancelled: boolean; limit: number };

export function selectEvents(items: readonly Item[], sel: Selection) {
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const item of items) {
    const row = toRow(item);
    if (row === "empty") continue;
    if (!row) {
      unreadable++;
      continue;
    }
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (row.date < sel.from || row.date > sel.to) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  // The page drops an event once its day has come, at a time it does not say, so a period that takes
  // in today or earlier may miss some.
  const reachesPast = sel.from <= sel.today;
  return {
    source: "Rallys (rallys.dk)",
    total: rows.length,
    complete: unreadable === 0 && !reachesPast && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
