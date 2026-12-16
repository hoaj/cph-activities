// Pure helpers that turn parkrun.dk's roster dates and cancellations into the command's rows.

/**
 * The parkruns in Copenhagen and Frederiksberg, a fixed list: names and points from parkrun's own events.json
 * (https://images.parkrun.com/events.json, Danish events have countrycode 23), read once on 2026-12-16 and kept to
 * those in lat 55.61–55.74, lng 12.45–12.66 (Lyngby is outside). A new Copenhagen parkrun is one more line here.
 */
export const EVENTS = [
  { slug: "faelledparken", title: "Fælledparken parkrun", venue: "Fælledparken", address: "Fælledparken på Østerbro, København", point: { lat: 55.701775, lng: 12.568917 } },
  { slug: "amager", title: "Amager Fælled parkrun", venue: "Amager Fælled", address: "Amager Fælled, København", point: { lat: 55.653057, lng: 12.575108 } },
  { slug: "amagerstrandpark", title: "Amager Strandpark parkrun", venue: "Amager Strandpark", address: "Amager Strandpark, København", point: { lat: 55.662538, lng: 12.635341 } },
  { slug: "damhusengen", title: "Damhusengen parkrun", venue: "Damhusengen", address: null, point: { lat: 55.681924, lng: 12.471907 } },
] as const;
export type ParkrunEvent = (typeof EVENTS)[number];

const ORIGIN = "https://www.parkrun.dk";
/** Every parkrun starts at 09:00; the roster names dates only. */
export const START = "09:00";
export const DESCRIPTION =
  "Gratis, tidtaget 5 km løb eller gåtur hver lørdag kl. 9. Åbent for alle; tilmelding (gratis, én gang) er kun nødvendig for at få en tid.";

/** Month names and abbreviations, Danish and English, by their first three letters. */
const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, maj: 5, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, dec: 12,
};

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/**
 * A date as parkrun's pages write it, YYYY-MM-DD; null when it cannot be read. The roster writes "19. dec. 2026",
 * the cancellations page "Saturday, 19 December 2026" (a weekday first is ignored).
 */
export function parseDate(text: string): string | null {
  const m = /(?:^|[\s,])(\d{1,2})\.?\s+(\p{L}+)\.?,?\s+(\d{4})\s*$/u.exec(text.trim());
  if (!m) return null;
  const month = MONTHS[m[2]!.toLowerCase().slice(0, 3)];
  if (!month) return null;
  const iso = `${m[3]}-${String(month).padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  return isRealDate(iso) ? iso : null;
}

/** An event's coming dates from its roster's header cells: the empty first cell skipped. */
export function rosterDates(cells: readonly string[]): { dates: string[]; unreadable: number } {
  const dates: string[] = [];
  let unreadable = 0;
  for (const cell of cells) {
    if (!cell.trim()) continue;
    const d = parseDate(cell);
    if (d) dates.push(d);
    else unreadable++;
  }
  return { dates: [...new Set(dates)].sort(), unreadable };
}

/** The event's slug in a link to its page ("https://www.parkrun.dk/faelledparken", with or without a slash). */
const slugOf = (href: string): string | null => {
  try {
    return new URL(href, ORIGIN).pathname.split("/").filter(Boolean)[0]?.toLowerCase() ?? null;
  } catch {
    return null;
  }
};

export type Cancellations = { text: string; days: string[]; lists: { events: string[] }[] };

/**
 * The cancelled runs as `<slug> <date>`, or null when the page cannot be read with certainty: a day heading that is
 * no date, headings and lists that do not pair up, or no heading and no "None!". Null is never guessed from.
 */
export function cancelledRuns(c: Cancellations): Set<string> | null {
  if (c.days.length === 0) return c.lists.length === 0 && /\bNone!/.test(c.text) ? new Set() : null;
  if (c.days.length !== c.lists.length) return null;
  const out = new Set<string>();
  for (const [i, day] of c.days.entries()) {
    const date = parseDate(day);
    if (!date) return null;
    for (const href of c.lists[i]!.events) {
      const slug = slugOf(href);
      if (slug) out.add(`${slug} ${date}`);
    }
  }
  return out;
}

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string;
  venue: string;
  address: string | null;
  point: { lat: number; lng: number };
  area: "cph";
  priceDKK: number;
  soldOut: boolean;
  cancelled: boolean;
  url: string;
  ticketUrl: null;
  description: string;
};

export const toRow = (e: ParkrunEvent, date: string, cancelled: boolean): Row => ({
  id: `${e.slug}-${date}`,
  title: e.title,
  date,
  time: START,
  venue: e.venue,
  address: e.address,
  point: { ...e.point },
  area: "cph",
  priceDKK: 0,
  soldOut: false,
  cancelled,
  url: `${ORIGIN}/${e.slug}/`,
  ticketUrl: null,
  description: DESCRIPTION,
});

export type Roster = { event: ParkrunEvent; cells: readonly string[] };
export type Selection = { today: string; from: string; to: string; includeCancelled: boolean; limit: number };

export function selectEvents(rosters: readonly Roster[], cancellations: Cancellations, sel: Selection) {
  const cancelled = cancelledRuns(cancellations);
  const rows: Row[] = [];
  let unreadable = 0;
  // A roster that ends before --to may not list the dates after its end yet.
  let shortRoster = false;
  for (const { event, cells } of rosters) {
    const r = rosterDates(cells);
    unreadable += r.unreadable;
    const last = r.dates.at(-1);
    if (!last || last < sel.to) shortRoster = true;
    for (const date of r.dates) {
      if (date < sel.from || date > sel.to) continue;
      const row = toRow(event, date, cancelled?.has(`${event.slug} ${date}`) ?? false);
      if (row.cancelled && !sel.includeCancelled) continue;
      rows.push(row);
    }
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, "da"));
  return {
    source: "parkrun (parkrun.dk)",
    total: rows.length,
    // The roster may drop today's run once it has started, and a roster or cancellations page that cannot be
    // read may hide rows or a cancellation: complete only when none of that can be.
    complete: sel.from > sel.today && !shortRoster && unreadable === 0 && cancelled !== null && rows.length <= sel.limit,
    unreadable,
    cancellationsRead: cancelled !== null,
    events: rows.slice(0, sel.limit),
  };
}
