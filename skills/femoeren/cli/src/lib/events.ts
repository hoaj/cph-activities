// Pure helpers that turn 5oeren.dk's calendar entries (The Events Calendar) into the command's rows.

export type Entry = {
  id: number;
  title: string;
  description?: string | null;
  url: string;
  all_day: boolean;
  /** Wall clock in Copenhagen, "YYYY-MM-DD HH:MM:SS". */
  start_date: string;
  end_date: string;
  hide_from_listings?: boolean;
  venue?: { venue?: string | null; address?: string | null; zip?: string | null; city?: string | null } | unknown[] | null;
};

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  venue: string | null;
  address: string | null;
  area: "kbh" | "outside";
  price: string | null;
  soldOut: boolean;
  cancelled: boolean;
  url: string;
  ticketUrl: string | null;
  description: string | null;
};

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export const addDays = (day: string, n: number): string => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

const NAMED: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", hellip: "…" };
/** The WordPress text with its entities (&#8211;, &#038;, &amp;) turned back into characters. */
export const decode = (s: string): string =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  });

const text = (s: string | null | undefined): string | null => {
  const t = decode(s ?? "").replace(/\s+/g, " ").trim();
  return t || null;
};

/** HTML as one line of text, at most `max` characters. */
export const plain = (html: string | null | undefined, max = 500): string | null => {
  const t = text((html ?? "").replace(/<(br|\/p|\/div|\/li|\/h\d)\b[^>]*>/gi, " ").replace(/<[^>]*>/g, ""));
  return t && t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

/** A link to a ticket seller: its text says billet, or it goes to one of the sellers the site has used. */
const TICKETS = /(?:ticketmaster|billetnet|billetlugen|billetten|tikkio|universe)\./i;

/**
 * The description's ticket link, the price before it and the text after it. The site writes each concert the same way:
 * "Ståpladser / 285,- DKK i forsalg / Køb billetter her via Ticketmaster", then the text.
 */
export function readDescription(html: string | null | undefined): { price: string | null; ticketUrl: string | null; description: string | null } {
  const h = html ?? "";
  let ticketUrl: string | null = null;
  let at = -1;
  for (const m of h.matchAll(/<a\b[^>]*\bhref="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    if (/billet/i.test(m[2]!) || TICKETS.test(m[1]!)) {
      ticketUrl = decode(m[1]!);
      at = m.index! + m[0].length;
      break;
    }
  }
  if (at < 0) return { price: null, ticketUrl: null, description: plain(h) };
  const before = plain(h.slice(0, at).replace(/<a\b[\s\S]*?<\/a>/gi, ""), 200);
  const price = before && /\d\s*,-|\bdkk\b|\bkr\b|gratis|fri entr/i.test(before) ? before : null;
  // the text starts after the paragraph that holds the link
  const end = h.indexOf("</p>", at);
  return { price, ticketUrl, description: plain(end < 0 ? h.slice(at) : h.slice(end + 4)) };
}

const CPH_POSTCODES = ["2100", "2150", "2200", "2300", "2400", "2450", "2500", "2700", "2720"]; // Ø, Nordhavn, N, S, NV, SV, Valby, Brønshøj, Vanløse
/** Copenhagen here is Københavns + Frederiksberg Kommune: 1000–2000 and the postcodes above. */
export const isCphPostcode = (postcode: string): boolean => (postcode >= "1000" && postcode <= "2000") || CPH_POSTCODES.includes(postcode);
/** Towns outside Copenhagen that the association's venues without a postcode name ("Kulturværftet, Helsingør", "Sneglen, Kastrup Strandpark"). */
const OUTSIDE = /(?<!\p{L})(?:kastrup|tårnby|dragør|greve|helsingør|odense|aarhus|roskilde)(?!\p{L})/iu;

/** The postcode decides; without one, a town outside Copenhagen in the place's name. Most of the venues are on Amager. */
export const areaOf = (venue: string | null, zip: string | null): "kbh" | "outside" =>
  zip && /^\d{4}$/.test(zip) ? (isCphPostcode(zip) ? "kbh" : "outside") : venue && OUTSIDE.test(venue) ? "outside" : "kbh";

const DAY = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/;
/** The site marks a sold-out concert in its title: "G-Eazy (US) – UDSOLGT!". */
const SOLD_OUT = /\s*[-–—]?\s*udsolgt\s*!*\s*$/i;

/** The concert's row; null when its date cannot be read or it has no title. */
export function toRow(e: Entry): Row | null {
  const full = text(e.title);
  const start = e.start_date.match(DAY);
  if (!full || !start || !isRealDate(start[1]!)) return null;
  const soldOut = SOLD_OUT.test(full);
  const title = soldOut ? full.replace(SOLD_OUT, "") || full : full;
  const v = e.venue && !Array.isArray(e.venue) ? e.venue : null;
  const venue = text(v?.venue);
  const zip = text(v?.zip);
  const street = text(v?.address);
  const town = [zip, text(v?.city)].filter(Boolean).join(" ");
  const { price, ticketUrl, description } = readDescription(e.description);
  return {
    id: String(e.id),
    title,
    date: start[1]!,
    time: e.all_day ? null : start[2]!,
    venue,
    address: street ? [street, town].filter(Boolean).join(", ") : null,
    area: areaOf(venue, zip),
    price,
    soldOut,
    cancelled: /(?<!\p{L})aflys/iu.test(full),
    url: e.url,
    ticketUrl,
    description,
  };
}

export type Selection = {
  from: string;
  to: string;
  includeCancelled: boolean;
  limit: number;
  /** The calendar had pages left that were not read. */
  truncated: boolean;
};

export function selectEvents(entries: readonly Entry[], sel: Selection) {
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const e of entries) {
    if (e.hide_from_listings) continue;
    const row = toRow(e);
    if (row === null) {
      unreadable++;
      continue;
    }
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (row.date < sel.from || row.date > sel.to) continue;
    if (row.cancelled && !sel.includeCancelled) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"} ${a.title}`.localeCompare(`${b.date} ${b.time ?? "99:99"} ${b.title}`));
  return {
    source: "Musikforeningen 5-øren (5oeren.dk)",
    total: rows.length,
    complete: !sel.truncated && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
