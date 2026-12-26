// Pure helpers that turn an entry in Kellervenner's calendar (The Events Calendar) into the command's row.

export const VENUE = "Kellervenner";
export const ADDRESS = "Hollænderdybet 1, 2300 København S";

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
  categories: string[];
  priceDKK: number | null;
  free: boolean | null;
  priceText: string | null;
  soldOut: true | null;
  cancelled: boolean;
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
/** HTML as one line of text, its entities (&#038;, &#8211;) turned back into characters; null when empty. */
export function plain(html: Text): string | null {
  const text = (html ?? "")
    .replace(/<(?:br|\/p|\/div|\/li|\/h\d)\b[^>]*>/gi, " ")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] !== "#") return NAMED[e.toLowerCase()] ?? m;
      const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
    });
  return text.replace(/\s+/g, " ").trim() || null;
}

// A status the bar puts before or after the title: "LASSE RIMMER & gæster – UDSOLGT!".
// "Udskudt fra 3. marts" is the new date's own entry, so that is no status.
const WORD = String.raw`(udsolgt|sold[\s-]?out|aflyst|cancell?ed|udskudt|postponed)(?!\p{L}|\s+fra(?!\p{L}))`;
const LEADING = new RegExp(String.raw`^[(\[]?\s*${WORD}\s*(?:[)\]]\s*[-–—:!|]*|[-–—:!|]+)\s*`, "iu");
const TRAILING = new RegExp(String.raw`(?:\s*[-–—:|]\s*${WORD}[\s!.]*|\s*[(\[]\s*${WORD}[^)\]]*[)\]][\s!.]*)$`, "iu");
// In capitals it needs no mark beside it: "UDSOLGT Lasse Rimmer". "NÆSTEN UDSOLGT" still has tickets.
const CAPITALS = /^(UDSOLGT|SOLD OUT|AFLYST|CANCELLED|UDSKUDT)(?!\s+FRA(?!\p{L}))\s+|(?<!NÆSTEN|SNART)\s+(UDSOLGT|SOLD OUT|AFLYST|CANCELLED|UDSKUDT)[\s!.]*$/u;
// With more words after it: "Planted – AFLYST PGA. SYGDOM", "Planted – udskudt til 14. marts". Or nothing else at all: "AFLYST".
const CALLED_OFF = /(?:^|[-–—:|!,/*(\[]\s*)(?:aflyst|aflyses|cancell?ed|udskudt|postponed)(?!\p{L}|\s+fra(?!\p{L}))/iu;

/** The title without its status words, and the status they gave. */
export function statusOf(raw: string): { title: string; soldOut: true | null; cancelled: boolean } {
  let title = raw;
  let soldOut: true | null = null;
  let cancelled = false;
  for (;;) {
    const m = LEADING.exec(title) ?? TRAILING.exec(title) ?? CAPITALS.exec(title);
    if (!m) break;
    if (/^(?:udsolgt|sold)/i.test((m[1] ?? m[2])!)) soldOut = true;
    else cancelled = true;
    title = (title.slice(0, m.index) + title.slice(m.index + m[0].length)).trim();
  }
  return { title, soldOut, cancelled: cancelled || CALLED_OFF.test(title) };
}

const categoriesOf = (e: Entry): string[] => (e.categories ?? []).map((c) => plain(c.name)).filter((c): c is string => c !== null);

/** An entry that says the bar is closed (LUKKET, over days, with the price "Gratis") or let for a private party: nothing a visitor can go to. */
export const isClosed = (e: Entry): boolean => {
  const title = plain(e.title) ?? "";
  return (
    /(?<!\p{L})lukket(?!\p{L})|^closed(?!\p{L})|(?<!\p{L})private?\s*(?:arrangement|event|fest|party|selskab)/iu.test(title) ||
    categoriesOf(e).some((c) => /^privat/i.test(c))
  );
};

/**
 * `120,00kr.` as 120, written `120 kr.`; `Gratis` and `FREE` alone are free. Two prices (`100,00kr. – 150,00kr.`) give no
 * amount, and neither does a free with a condition: the text has them.
 */
export function priceOf(cost: Text): Pick<Row, "priceDKK" | "free" | "priceText"> {
  const text = plain(cost)?.replace(/(\d),00(?!\d)/g, "$1").replace(/(\d)\s*kr\.?/gi, "$1 kr.") ?? null;
  if (text && /^(?:gratis|free|fri entr[eé]|0 kr\.)[.!]?$/i.test(text)) return { priceDKK: 0, free: true, priceText: "Gratis" };
  const amounts = [...(text ?? "").matchAll(/\d{1,3}(?:\.\d{3})+|\d+(?:,\d{2})?/g)].map((m) => Number(m[0].replace(/\./g, "").replace(",", ".")));
  const one = amounts.length === 1 && amounts[0]! > 0;
  return { priceDKK: one ? amounts[0]! : null, free: amounts.length > 0 && amounts.every((n) => n > 0) ? false : null, priceText: text };
}

/** The ticket link itself: the bar copies it from Facebook, wrapped in l.facebook.com and with its tracking on. */
export function ticketUrlOf(website: Text): string | null {
  const parse = (s: string | null) => (s && URL.canParse(s) ? new URL(s) : null);
  let url = parse(plain(website));
  if (url && /^lm?\.facebook\.com$/.test(url.hostname)) url = parse(url.searchParams.get("u"));
  if (url?.protocol !== "https:") return null;
  for (const key of ["fbclid", "_gl"]) url.searchParams.delete(key);
  return url.href;
}

/** Københavns and Frederiksberg Kommune: 1000–2000 and the districts' postcodes. No postcode is the bar itself, or unknown: kept. */
const inCph = (zip: string | null) => !zip || /^(?:1\d{3}|2000|2100|2150|2200|2300|2400|2450|2500|2700|2720)$/.test(zip);

const placeOf = (e: Entry) => {
  const place = e.venue && !Array.isArray(e.venue) ? e.venue : null;
  const [name, street, zip, city] = [place?.venue, place?.address, place?.zip, place?.city].map(plain) as (string | null)[];
  const elsewhere = name && name !== VENUE;
  const address = elsewhere ? [street, [zip, city].filter(Boolean).join(" ")].filter(Boolean).join(", ") || null : ADDRESS;
  return { venue: elsewhere ? name : VENUE, address, inside: !elsewhere || inCph(zip!) };
};

const CLOCK = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/;
const at = (s: string) => {
  const m = CLOCK.exec(s);
  return m && isRealDate(m[1]!) ? { date: m[1]!, time: m[2]! } : null;
};

/** Whether an entry has the title and start that every entry has. */
export const isReadable = (e: Entry): boolean => plain(e.title) !== null && at(e.start_date) !== null;

/** One entry as a row; null for one with no title or readable start, or that runs over several days, which the command counts as unreadable. */
export function toRow(e: Entry): Row | null {
  const start = at(e.start_date);
  const end = at(e.end_date);
  const { title, ...status } = statusOf(plain(e.title) ?? "");
  if (!start || !title) return null;
  // a night may end the next morning; anything longer is days whose hours the calendar does not say
  if (end && end.date > start.date && !(end.date === addDays(start.date, 1) && end.time <= start.time)) return null;
  const { venue, address } = placeOf(e);
  return {
    // each showing is an entry of its own in the calendar
    id: String(e.id),
    title,
    date: start.date,
    time: e.all_day ? null : start.time,
    // the calendar repeats the start when the bar gave no end
    endTime: e.all_day || !end || e.end_date === e.start_date ? null : end.time,
    venue,
    address,
    area: "kbh",
    categories: categoriesOf(e),
    ...priceOf(e.cost),
    ...status,
    url: e.url,
    ticketUrl: ticketUrlOf(e.website),
    description: plain(e.description),
  };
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
    if (seen.has(e.id) || e.hide_from_listings || isClosed(e) || !placeOf(e).inside) continue;
    seen.add(e.id);
    const row = toRow(e);
    if (!row) {
      // An entry dated outside the period says nothing about it.
      const start = at(e.start_date)?.date;
      if (!start || (start <= sel.to && (at(e.end_date)?.date ?? start) >= sel.from)) unreadable++;
      continue;
    }
    if (row.date < sel.from || row.date > sel.to) continue;
    if (row.cancelled && !sel.includeCancelled) continue;
    if (!words.every((w) => fold(`${row.title} ${row.categories.join(" ")} ${row.description ?? ""}`).includes(w))) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return {
    source: "Kellervenner (kellervenner.dk)",
    total: rows.length,
    // Today is never whole, as in the plugin's other sources: what has begun may be taken down.
    complete: sel.from > sel.today && !sel.truncated && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
