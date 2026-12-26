// Pure helpers that turn the calendar of Tapperiet BRUS (The Events Calendar) into the command's rows.

export const VENUE = "Tapperiet BRUS";
export const ADDRESS = "Guldbergsgade 29F, 2200 København N";

type Text = string | null | undefined;
export type Entry = {
  id: number;
  title: string;
  description?: Text;
  url: string;
  all_day: boolean;
  /** Wall clock in Copenhagen, "YYYY-MM-DD HH:MM:SS". */
  start_date: string;
  end_date: string;
  cost?: Text;
  website?: Text;
  hide_from_listings?: boolean;
  categories?: { name: string }[];
  venue?: { venue?: Text; address?: Text; zip?: Text; city?: Text } | unknown[] | null;
};

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  endTime: string | null;
  venue: string;
  address: string | null;
  area: "kbh";
  priceDKK: number | null;
  free: boolean | null;
  priceText: string | null;
  soldOut: true | null;
  cancelled: boolean;
  /** The site's own categories ("DJ Lineup", "Special Events"), joined; null when it gives none. */
  category: string | null;
  url: string;
  ticketUrl: string | null;
  description: string | null;
};

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export const addDays = (day: string, n: number): string => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

const NAMED: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", hellip: "…" };
/** The WordPress text with its entities (&#8211;, &#038;, &amp;) turned back into characters, on one line; null when empty. */
export function text(s: Text): string | null {
  const t = (s ?? "").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== "#") return NAMED[e.toLowerCase()] ?? m;
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
  });
  return t.replace(/\s+/g, " ").trim() || null;
}

/** HTML as one line of text, at most `max` characters. */
export const plain = (html: Text, max = 500): string | null => {
  const t = text((html ?? "").replace(/<(br|\/p|\/div|\/li|\/h\d)\b[^>]*>/gi, " ").replace(/<[^>]*>/g, ""));
  return t && t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

// A status the bar puts before or after the title: "SOLD OUT: Beer dinner", "Quiz – AFLYST".
const WORD = String.raw`(udsolgt|sold[\s-]out|aflyst|cancell?ed|udskudt|postponed)(?!\p{L})`;
const LEADING = new RegExp(String.raw`^[(\[]?\s*${WORD}\s*(?:[)\]]\s*[-–—:!|]*|[-–—:!|]+)\s*`, "iu");
const TRAILING = new RegExp(String.raw`(?:\s*[-–—:|]\s*${WORD}[\s!.]*|\s*[(\[]\s*${WORD}[^)\]]*[)\]][\s!.]*)$`, "iu");

/** The title without its status words, and the status they gave. */
export function statusOf(raw: string): { title: string; soldOut: true | null; cancelled: boolean } {
  let title = raw;
  let soldOut: true | null = null;
  let cancelled = false;
  for (;;) {
    const m = LEADING.exec(title) ?? TRAILING.exec(title);
    if (!m) break;
    if (/^(udsolgt|sold)/i.test(m[1] ?? m[2]!)) soldOut = true;
    else cancelled = true;
    title = (title.slice(0, m.index) + title.slice(m.index + m[0].length)).trim();
  }
  return { title, soldOut, cancelled };
}

/**
 * The calendar's cost field: "Free" or "Gratis" alone is free for all; "150 DKK", "DKK 150" or "150,-" is 150. Anything
 * else ("Free with a ticket", "100-150 DKK") gives no amount and free null: the text has it.
 */
export function priceOf(cost: Text): Pick<Row, "priceDKK" | "free" | "priceText"> {
  const priceText = text(cost);
  if (/^(?:free|gratis)(?: (?:entry|entrance|admission|adgang|entré))?[.!]?$/i.test(priceText ?? "")) return { priceDKK: 0, free: true, priceText };
  const amount = /^(?:dkk|kr\.?)?\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{2})?\s*(?:dkk|kr\.?|,-)?$/i.exec(priceText ?? "")?.[1];
  if (!amount) return { priceDKK: null, free: null, priceText };
  const priceDKK = Number(amount.replace(/\./g, ""));
  return { priceDKK, free: priceDKK > 0 ? false : null, priceText };
}

/** Copenhagen here is Københavns and Frederiksberg Kommune: 1000–2450 (2300 Amager too), 2500 Valby, 2700 Brønshøj, 2720 Vanløse. */
export const isCphPostcode = (zip: string): boolean => (zip >= "1000" && zip <= "2450") || ["2500", "2700", "2720"].includes(zip);

/** A notice that the bar is closed ("CLOSED FOR A PRIVATE EVENT"): not an event, so never a row. */
export const CLOSED = /^(?:closed|lukket)(?!\p{L})|(?<!\p{L})closed for (?:a )?private/iu;
/** A session only for members: hvaskerder shows only what is free or paid per time, so never a row. A member discount is fine. */
export const MEMBERS = /(?<!\p{L})(?:members?[\s-]only|only for members|kun for (?:\p{L}+ )?medlemmer|medlemsarrangement|medlemsaften)(?!\p{L})/iu;
/**
 * The longest run that is an event, in days. Longer is an offer that runs for weeks, such as the Christmas menu
 * ("Christmas at Brus", 17 Nov to 23 Dec, a julefrokost menu): not an event, so never a row.
 */
export const LONGEST_RUN = 7;

const DAY = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/;
/** A night that ends by 06:00 belongs to the evening before: a DJ night from 22:00 to 02:00 is one row on its first day. */
const NIGHT_ENDS = "06:00";

/**
 * One row per day of the entry inside from..to: a DJ night is one row, a street party from Thursday 12:00 to Sunday 23:00
 * is four, each with the entry's hours. An empty list for what is no event for the map (a closing notice, an offer that
 * runs for weeks, a members' session, a place outside the two kommuner); null when its title or dates cannot be read.
 */
export function toRows(e: Entry, from: string, to: string): Row[] | null {
  const raw = text(e.title);
  const start = DAY.exec(e.start_date);
  const end = DAY.exec(e.end_date);
  if (!raw || !start || !end || !isRealDate(start[1]!) || !isRealDate(end[1]!)) return null;
  const { title, ...status } = statusOf(raw);
  if (!title) return null;
  const description = plain(e.description);
  if (CLOSED.test(raw) || MEMBERS.test(`${raw} ${plain(e.description, Infinity) ?? ""}`)) return [];
  const firstDate = start[1]!;
  const lastDate = end[1]! <= firstDate ? firstDate : !e.all_day && end[2]! <= NIGHT_ENDS ? addDays(end[1]!, -1) : end[1]!;
  if (lastDate > addDays(firstDate, LONGEST_RUN - 1)) return [];
  const v = e.venue && !Array.isArray(e.venue) ? e.venue : null;
  const zip = text(v?.zip);
  if (zip && /^\d{4}$/.test(zip) && !isCphPostcode(zip)) return [];
  const street = text(v?.address);
  // the bar's own place, or none given
  const own = !street || /^guldbergsgade 29/i.test(street);
  const website = text(e.website) ?? "";
  const shared = {
    title,
    time: e.all_day ? null : start[2]!,
    endTime: e.all_day || e.end_date === e.start_date ? null : end[2]!,
    venue: own ? VENUE : (text(v?.venue) ?? street!),
    address: own ? ADDRESS : [street, [zip, text(v?.city)].filter(Boolean).join(" ")].filter(Boolean).join(", "),
    area: "kbh" as const,
    ...priceOf(e.cost),
    ...status,
    category: (e.categories ?? []).map((c) => text(c.name)).filter(Boolean).join(", ") || null,
    url: e.url,
    ticketUrl: website.startsWith("https://") && !website.startsWith("https://tapperietbrus.dk") ? website : null,
    description,
  };
  const rows: Row[] = [];
  for (let day = firstDate < from ? from : firstDate; day <= lastDate && day <= to; day = addDays(day, 1)) {
    rows.push({ id: `${e.id}-${day}`, date: day, ...shared });
  }
  return rows;
}

export type Selection = {
  today: string;
  from: string;
  to: string;
  query?: string;
  includeCancelled: boolean;
  limit: number;
  /** The calendar had pages left that were not read. */
  truncated: boolean;
};

export function selectEvents(entries: readonly Entry[], sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<number>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const e of entries) {
    if (e.hide_from_listings || seen.has(e.id)) continue;
    seen.add(e.id);
    const days = toRows(e, sel.from, sel.to);
    if (days === null) {
      unreadable++;
      continue;
    }
    for (const row of days) {
      if (row.cancelled && !sel.includeCancelled) continue;
      if (!words.every((w) => fold(`${row.title} ${row.description ?? ""}`).includes(w))) continue;
      rows.push(row);
    }
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"} ${a.title}`.localeCompare(`${b.date} ${b.time ?? "99:99"} ${b.title}`));
  return {
    source: "Tapperiet BRUS (tapperietbrus.dk)",
    total: rows.length,
    // The calendar may drop an event of today once it has started.
    complete: sel.from > sel.today && !sel.truncated && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
