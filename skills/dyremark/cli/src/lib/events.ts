// Pure helpers that turn boernenesdyremark.dk's calendar entries (The Events Calendar) into the command's rows.

export type Entry = {
  id: number;
  title: string;
  description?: string | null;
  url: string;
  all_day: boolean;
  /** Wall clock in Copenhagen, "YYYY-MM-DD HH:MM:SS". */
  start_date: string;
  end_date: string;
  cost?: string | null;
  hide_from_listings?: boolean;
  venue?: { venue?: string | null; address?: string | null; zip?: string | null; city?: string | null } | unknown[] | null;
};

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  endTime: string | null;
  firstDate: string;
  lastDate: string;
  venue: string | null;
  address: string | null;
  area: "cph" | "outside";
  price: string | null;
  cancelled: boolean;
  url: string;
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

const CPH_POSTCODES = ["2100", "2150", "2200", "2300", "2400", "2450", "2500", "2700", "2720"]; // Ø, Nordhavn, N, S, NV, SV, Valby, Brønshøj, Vanløse
/** Copenhagen here is Københavns + Frederiksberg Kommune: 1000–2000 and the postcodes above. The farm itself is in 2450. */
export const areaOf = (zip: string | null): "cph" | "outside" =>
  zip && /^\d{4}$/.test(zip) && !((zip >= "1000" && zip <= "2000") || CPH_POSTCODES.includes(zip)) ? "outside" : "cph";

/** The sign-up evenings for the waitlist for horse and rabbit shares ("Ventelisteopskrivning"): not events for the map, so never a row. */
export const WAITLIST = /ventelisteopskrivning/i;

const DAY = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/;

/**
 * One row per day of the entry inside from..to: the Christmas tree sale runs for weeks, open the same hours each day. An entry
 * whose end comes on a later day at an earlier clock (22:00 to 01:00, a weekend camp) is one run, not daily hours: only its
 * first day is a row. Null when its dates cannot be read or it has no title.
 */
export function toRows(e: Entry, from: string, to: string): Row[] | null {
  const title = text(e.title);
  const start = e.start_date.match(DAY);
  const end = e.end_date.match(DAY);
  if (!title || !start || !end || !isRealDate(start[1]!) || !isRealDate(end[1]!)) return null;
  const firstDate = start[1]!;
  // an entry that ends at midnight is over when the day before ends
  const lastDate = end[1]! > firstDate && end[2] === "00:00" ? addDays(end[1]!, -1) : end[1]! < firstDate ? firstDate : end[1]!;
  const oneRun = !e.all_day && end[1]! > firstDate && end[2]! <= start[2]!;
  const v = e.venue && !Array.isArray(e.venue) ? e.venue : null;
  const zip = text(v?.zip);
  const street = text(v?.address);
  const town = [zip, text(v?.city)].filter(Boolean).join(" ");
  const shared = {
    title,
    time: e.all_day ? null : start[2]!,
    // a run over more than one night has no end on its first day
    endTime: e.all_day || end[2] === "00:00" || (oneRun && end[1] !== addDays(firstDate, 1)) ? null : end[2]!,
    firstDate,
    lastDate,
    venue: text(v?.venue),
    address: street ? [street, town].filter(Boolean).join(", ") : null,
    area: areaOf(zip),
    price: text(e.cost),
    cancelled: /(?<!\p{L})aflys/iu.test(title),
    url: e.url,
    description: plain(e.description),
  };
  const rows: Row[] = [];
  const last = oneRun ? firstDate : lastDate;
  for (let day = firstDate < from ? from : firstDate; day <= last && day <= to; day = addDays(day, 1)) {
    rows.push({ id: `${e.id}@${day}`, date: day, ...shared });
  }
  return rows;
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
  const seen = new Set<number>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const e of entries) {
    if (e.hide_from_listings || WAITLIST.test(e.title) || seen.has(e.id)) continue;
    seen.add(e.id);
    const days = toRows(e, sel.from, sel.to);
    if (days === null) {
      unreadable++;
      continue;
    }
    for (const row of days) if (!row.cancelled || sel.includeCancelled) rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"} ${a.title}`.localeCompare(`${b.date} ${b.time ?? "99:99"} ${b.title}`));
  return {
    source: "Børnenes Dyremark (boernenesdyremark.dk)",
    total: rows.length,
    complete: !sel.truncated && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
