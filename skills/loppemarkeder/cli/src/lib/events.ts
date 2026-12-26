// Pure helpers that turn loppemarkeder.dk's calendar entries (The Events Calendar) into the command's rows.
// The calendar covers all of Denmark; the rows are Københavns and Frederiksberg Kommune's unless all are asked for.

export type Entry = {
  id: number;
  title: string;
  description?: string | null;
  url: string;
  all_day: boolean;
  /** Local time in Copenhagen, "YYYY-MM-DD HH:MM:SS". */
  start_date: string;
  end_date: string;
  cost?: string | null;
  website?: string | null;
  hide_from_listings?: boolean;
  categories?: { name: string }[];
  venue?: { venue?: string | null; address?: string | null; zip?: string | null } | unknown[] | null;
};

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  endTime: string | null;
  endDate: string;
  venue: string | null;
  address: string | null;
  postcode: string | null;
  area: "kbh" | "outside";
  categories: string[];
  price: string | null;
  cancelled: boolean;
  url: string;
  website: string | null;
  description: string | null;
};

/** How many days before --from and after --to the command asks for, so a market over several days is found on each of them. */
export const MARGIN_DAYS = 31;

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export const addDays = (day: string, n: number): string => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

const NAMED: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };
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

/** The description's HTML as one line of text, at most 500 characters. */
export const plain = (html: string | null | undefined): string | null => {
  const t = text((html ?? "").replace(/<(br|\/p|\/div|\/li|\/h\d)\b[^>]*>/gi, " ").replace(/<[^>]*>/g, ""));
  return t && t.length > 500 ? `${t.slice(0, 499)}…` : t;
};

const CPH_POSTCODES = [2100, 2150, 2200, 2300, 2400, 2450, 2500, 2700, 2720]; // Ø, Nordhavn, N, S, NV, SV, Valby, Brønshøj, Vanløse

/** Copenhagen here is Københavns + Frederiksberg Kommune: 1000–2000 and the postcodes above. */
export const isCphPostcode = (postcode: string): boolean => {
  const n = Number(postcode);
  return Number.isInteger(n) && ((n >= 1000 && n <= 2000) || CPH_POSTCODES.includes(n));
};

/** A postcode is four digits followed by a town ("2100 Kbh Ø"), never a house number. */
export const postcodeOf = (s: string | null): string | null => s?.match(/\b(\d{4})\s+\p{L}/u)?.[1] ?? null;
/** In free text only a whole address counts, house number and comma first ("Hvidovrevej 280, 2650 Hvidovre"), so a year never does. */
export const postcodeInText = (s: string | null): string | null => s?.match(/\d+\s?[a-zæøå]?,\s*(\d{4})\s+\p{L}/iu)?.[1] ?? null;

/** Names that put a place without a postcode in Copenhagen or Frederiksberg. */
const CPH_PLACE = /k[øo]benhavn|\bkbh\b|copenhagen|frederiksberg|vanløse|valby|brønshøj|husum|nørrebro|østerbro|vesterbro|amager|sydhavn|nordvest|bispebjerg|christianshavn|islands brygge|ørestad|nordhavn|indre by|kongens enghave/i;
/** The site's own region for the capital and its suburbs. */
const REGION = "Storkøbenhavn";

/** The market's postcode: in its place's text, else the place's own field, else in an address in its description. */
export const marketPostcode = (venue: string | null, address: string | null, zip: string | null, description: string | null): string | null =>
  postcodeOf(address) ?? postcodeOf(venue) ?? zip?.match(/^\d{4}$/)?.[0] ?? postcodeInText(description);

/**
 * Whether the market lies in Copenhagen: its postcode decides (the region Storkøbenhavn also takes in the suburbs);
 * without one, the site's region or a Copenhagen name.
 */
export const inCph = (venue: string | null, address: string | null, title: string, categories: readonly string[], postcode: string | null): boolean => {
  if (postcode) return isCphPostcode(postcode);
  return categories.includes(REGION) || CPH_PLACE.test([venue, address, title].join(" "));
};

const DAY = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/;

/** One row per day the market is held, none for one outside Copenhagen unless asked for; null when its dates cannot be read or it has no title. */
export function toRows(e: Entry, includeOutside = false): Row[] | null {
  const title = text(e.title);
  const start = e.start_date.match(DAY);
  const end = e.end_date.match(DAY);
  if (!title || !start || !end || !isRealDate(start[1]!) || !isRealDate(end[1]!) || end[1]! < start[1]!) return null;
  const v = e.venue && !Array.isArray(e.venue) ? e.venue : null;
  const venue = text(v?.venue);
  const address = text(v?.address);
  const categories = (e.categories ?? []).map((c) => text(c.name)).filter((c): c is string => c !== null);
  const description = plain(e.description);
  const postcode = marketPostcode(venue, address, text(v?.zip), description);
  const area = inCph(venue, address, title, categories, postcode) ? "kbh" : "outside";
  if (area === "outside" && !includeOutside) return [];
  const rows: Row[] = [];
  for (let day = start[1]!; day <= end[1]!; day = addDays(day, 1)) {
    rows.push({
      id: `${e.id}-${day}`,
      title,
      date: day,
      // a market over several days: its first opening and last closing, on each day
      time: e.all_day ? null : start[2]!,
      endTime: e.all_day ? null : end[2]!,
      endDate: end[1]!,
      venue,
      address,
      postcode,
      area,
      categories,
      price: text(e.cost),
      cancelled: /\baflys/i.test(title),
      url: e.url,
      website: text(e.website),
      description,
    });
  }
  return rows;
}

export type Selection = {
  from: string;
  to: string;
  includeCancelled: boolean;
  includeOutside: boolean;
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
    const own = toRows(e, sel.includeOutside);
    if (own === null) {
      unreadable++;
      continue;
    }
    for (const row of own) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      if (row.date < sel.from || row.date > sel.to) continue;
      if (row.cancelled && !sel.includeCancelled) continue;
      rows.push(row);
    }
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"} ${a.title}`.localeCompare(`${b.date} ${b.time ?? "99:99"} ${b.title}`));
  return {
    source: "Loppemarkeder.dk (loppemarkeder.dk)",
    total: rows.length,
    complete: !sel.truncated && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
