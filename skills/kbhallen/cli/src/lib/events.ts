// Pure helpers that turn an event in K.B. Hallen's calendar into the command's row.

export const VENUE = "K.B. Hallen";
export const ADDRESS = "Peter Bangs Vej 147, 2000 Frederiksberg";
const ORIGIN = "https://kbhallen.dk";

/** An event as the calendar's list shows it. */
export type Shown = Record<"path" | "title" | "subtitle" | "status", string | null>;
/** The same event in the page's schema.org data, which has its day, its times and its text. */
export type Details = { url: string; startDate: string; doorTime?: string | null; endDate?: string | null; description?: string | null };

export type Row = {
  id: string;
  title: string;
  subtitle: string | null;
  date: string;
  time: string | null;
  doorsTime: string | null;
  endTime: string | null;
  venue: string;
  address: string;
  area: "kbh";
  priceDKK: number | null;
  free: boolean | null;
  priceText: string | null;
  status: string | null;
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

const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

const NAMED: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", hellip: "…" };
/** The text with its HTML entities (&amp;) turned back into characters, without its empty lines; null when empty. */
export function plain(s: string | null | undefined): string | null {
  const text = (s ?? "").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== "#") return NAMED[e.toLowerCase()] ?? m;
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
  });
  return text.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n") || null;
}

// A status the hall puts before or after the title: "UDSOLGT: Planted", "Planted – AFLYST".
const WORD = String.raw`(udsolgt|sold[\s-]?out|venteliste|aflyst|cancell?ed|udskudt|postponed)(?!\p{L})`;
const LEADING = new RegExp(String.raw`^[(\[]?\s*${WORD}\s*(?:[)\]]\s*[-–—:!|]*|[-–—:!|]+)\s*`, "iu");
const TRAILING = new RegExp(String.raw`(?:\s*[-–—:|]\s*|\s*[(\[]\s*)${WORD}\s*[)\]!.]*\s*$`, "iu");
// The button on the picture ("Venteliste") or the line under the title ("UDSOLGT (EKSTRA)") starts with it.
const FIRST = new RegExp(String.raw`^${WORD}`, "iu");

/** The title without its status words, and the status they, the line under it and the button on its picture give. */
export function statusOf(raw: string, ...others: (string | null)[]): { title: string; soldOut: true | null; cancelled: boolean } {
  let title = raw;
  const words = others.flatMap((s) => FIRST.exec(s ?? "")?.[1] ?? []);
  for (let m; (m = LEADING.exec(title) ?? TRAILING.exec(title)); ) {
    words.push(m[1]!);
    title = (title.slice(0, m.index) + title.slice(m.index + m[0].length)).trim();
  }
  // A waiting list is what a sold-out event has.
  const soldOut = (w: string) => /^(?:udsolgt|sold|venteliste)/i.test(w);
  return { title, soldOut: words.some(soldOut) || null, cancelled: words.some((w) => !soldOut(w)) };
}

/** `2027-01-15T20:00:00`, the hall's own clock, or `2027-01-23` alone, as its day and its time; null without a real day. */
export function momentOf(text: string | null | undefined): { date: string; time: string | null } | null {
  const m = /^(\d{4}-\d{2}-\d{2})(?:T([01]\d|2[0-3]):([0-5]\d)(?::\d{2})?)?$/.exec(text ?? "");
  return m && isRealDate(m[1]!) ? { date: m[1]!, time: m[2] ? `${m[2]}:${m[3]}` : null } : null;
}

/** The event's own part of its page's address, `cannonball-2027_2027-02-26`: one per day, so each day is a row. */
const slugOf = (address: string | null): string | null => /\/event\/([^/?#]+)\/?$/.exec(address ?? "")?.[1] ?? null;
/** The day in that part, for an event whose details cannot be read. */
const dayIn = (slug: string | null): string | null => /_(\d{4}-\d{2}-\d{2})(?!\d)/.exec(slug ?? "")?.[1] ?? null;

const dayAfter = (date: string) => new Date(Date.parse(`${date}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** One event as a row; null for one with no readable address, title or date, or that runs over several days, which the command counts as unreadable. */
export function toRow(shown: Shown, details: Details | undefined): Row | null {
  const id = slugOf(shown.path);
  const start = momentOf(details?.startDate);
  const subtitle = plain(shown.subtitle);
  const label = plain(shown.status);
  const { title, ...status } = statusOf(plain(shown.title) ?? "", subtitle, label);
  if (!id || !start || !title) return null;
  // A night that ends after midnight is one evening.
  if ((momentOf(details!.endDate)?.date ?? start.date) > dayAfter(start.date)) return null;
  const doors = momentOf(details!.doorTime)?.time ?? null;
  return {
    id,
    title,
    subtitle,
    date: start.date,
    time: start.time ?? doors,
    // Doors after the start are a slip in the calendar.
    doorsTime: doors && start.time && doors > start.time ? null : doors,
    endTime: null,
    venue: VENUE,
    address: ADDRESS,
    area: "kbh",
    // The site names no price: it is on the ticket seller's page.
    priceDKK: null,
    free: null,
    priceText: null,
    status: label,
    ...status,
    url: `${ORIGIN}/event/${id}/`,
    ticketUrl: null,
    description: plain(details!.description),
  };
}

export type Page = { events: Shown[]; details: Details[] };

const readAll = (page: Page) => {
  const details = new Map(page.details.map((d) => [slugOf(d.url), d]));
  return page.events.map((shown) => ({ slug: slugOf(shown.path), row: toRow(shown, details.get(slugOf(shown.path))) }));
};

/** Events in the page's data that its list does not show: rows the changed markup hides, never an emptier calendar. */
const unlisted = (page: Page) => {
  const listed = new Set(page.events.map((e) => slugOf(e.path)));
  return page.details.filter((d) => !listed.has(slugOf(d.url)));
};

/** Whether the page has events none of which can be read: a changed layout, not an empty calendar. */
export const isUnreadable = (page: Page) => page.events.length + page.details.length > 0 && !readAll(page).some((e) => e.row);

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number };

export function selectEvents(page: Page, sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = unlisted(page).filter((d) => {
    const start = momentOf(d.startDate)?.date;
    return !start || (start <= sel.to && (momentOf(d.endDate)?.date ?? start) >= sel.from);
  }).length;
  for (const { slug, row } of readAll(page)) {
    if (!row) {
      // An event on a day after the period says nothing about it; one before it may run into it.
      const day = dayIn(slug);
      if (!day || day <= sel.to) unreadable++;
      continue;
    }
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (row.date < sel.from || row.date > sel.to) continue;
    if (row.cancelled && !sel.includeCancelled) continue;
    if (!words.every((w) => fold(`${row.title} ${row.subtitle ?? ""} ${row.description ?? ""}`).includes(w))) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return {
    source: "K.B. Hallen (kbhallen.dk)",
    total: rows.length,
    // The calendar is of upcoming events, and may drop today's once it is over.
    complete: sel.from > sel.today && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
