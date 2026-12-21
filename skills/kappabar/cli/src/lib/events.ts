// Pure helpers that turn a tile of Kappa Bar's events page into the command's row.

export const VENUE = "Kappa Bar CPH";
export const ADDRESS = "Rådhusstræde 4A, 1466 København K";
export const PROGRAMME_URL = "https://kappabar.dk/copenhagen/events/";

export type Entry = { id: string | null; title: string | null; texts: (string | null)[] };

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  endTime: null;
  venue: string;
  address: string;
  area: "cph";
  priceDKK: null;
  free: null;
  priceText: null;
  soldOut: true | null;
  cancelled: boolean;
  url: string;
  ticketUrl: null;
  description: string | null;
};

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

// A status the bar puts before or after the title: "AFLYST: Dune Quiz", "Dune Quiz (UDSOLGT)".
const WORD = String.raw`(udsolgt|sold[\s-]?out|aflyst|cancell?ed|udskudt|postponed)(?!\p{L})`;
const LEADING = new RegExp(String.raw`^[(\[]?\s*${WORD}\s*(?:[)\]]\s*[-–—:!|]*|[-–—:!|]+)\s*`, "iu");
const TRAILING = new RegExp(String.raw`(?:\s*[-–—:|]\s*|\s*[(\[]\s*)${WORD}\s*[)\]!.]*\s*$`, "iu");
// The Danish ones in capitals need no dash: "Dune Quiz AFLYST", but not "NÆSTEN UDSOLGT". English ones may be the quiz's theme.
const CAPITALS = /^(UDSOLGT|AFLYST|UDSKUDT)(?!\p{L})[\s!.]*|(?<!(?<!\p{L})(?:[Nn]æsten|NÆSTEN|[Ii]kke|IKKE|[Ss]nart|SNART))\s+(UDSOLGT|AFLYST|UDSKUDT)[\s!.]*$/u;

/** The title without its status words, and the status they gave. */
export function statusOf(raw: string): { title: string; soldOut: true | null; cancelled: boolean } {
  let title = raw.replace(/\s+/g, " ").trim();
  let soldOut: true | null = null;
  let cancelled = false;
  for (;;) {
    const m = LEADING.exec(title) ?? TRAILING.exec(title) ?? CAPITALS.exec(title);
    if (!m) break;
    if (/^(?:udsolgt|sold)/i.test((m[1] ?? m[2])!)) soldOut = true;
    else cancelled = true;
    title = (title.slice(0, m.index) + title.slice(m.index + m[0].length)).trim();
  }
  return { title, soldOut, cancelled };
}

const START = /^(\d{4}-\d{2}-\d{2})(?:\s+(\d{2}:\d{2})(?::\d{2})?)?$/;

/** The tile's "2026-12-23 19:00:00" as its day and its time, as the page shows them; null without a real day. Midnight is a start nobody filled in: the bar has closed by then. */
export function startOf(texts: readonly (string | null)[]): { date: string; time: string | null } | null {
  for (const text of texts) {
    const m = START.exec(text?.trim() ?? "");
    if (m && isRealDate(m[1]!)) return { date: m[1]!, time: m[2] && m[2] !== "00:00" && m[2] < "24:00" ? m[2] : null };
  }
  return null;
}

/** How many pages the list says it has, from its own settings; null when the page has no list, or one that does not say. */
export function pagesOf(settings: string | null): number | null {
  const m = /"max_num_pages":(\d+)/.exec(settings ?? "");
  return m ? Number(m[1]) : null;
}

/** One tile as a row; null for one with no readable id, date or title, which the command counts as unreadable. */
export function toRow(e: Entry): Row | null {
  const id = /^post-(\d+)$/.exec(e.id ?? "")?.[1];
  const start = startOf(e.texts);
  const { title, ...status } = statusOf(e.title ?? "");
  if (!id || !start || !title) return null;
  // The tile repeats the title as a text of its own; what else it holds is said of the event.
  const more = e.texts.map((t) => t?.trim() ?? "").filter((t) => t && t !== e.title?.trim() && !START.test(t));
  return {
    id,
    title,
    date: start.date,
    time: start.time,
    endTime: null,
    venue: VENUE,
    address: ADDRESS,
    area: "cph",
    // The page states no price, and none is not the same as free.
    priceDKK: null,
    free: null,
    priceText: null,
    ...status,
    // An event's own page holds its title alone, and nothing links to it: this opens the programme at the event.
    url: `${PROGRAMME_URL}#post-${id}`,
    ticketUrl: null,
    description: more.join("\n") || null,
  };
}

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number };

export function selectEvents(page: { list: string | null; events: readonly Entry[] }, sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const entry of page.events) {
    const row = toRow(entry);
    if (!row) {
      // A tile dated outside the period says nothing about it.
      const date = startOf(entry.texts)?.date;
      if (!date || (date >= sel.from && date <= sel.to)) unreadable++;
      continue;
    }
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (row.date < sel.from || row.date > sel.to) continue;
    if (row.cancelled && !sel.includeCancelled) continue;
    if (!words.every((w) => fold(`${row.title} ${row.description ?? ""}`).includes(w))) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return {
    source: "Kappa Bar CPH (kappabar.dk)",
    total: rows.length,
    // The programme is of upcoming events, and may drop today's once it has begun. A list of more than one page shows only
    // its first; no list at all is an empty programme or a changed page, which look the same.
    complete: sel.from > sel.today && unreadable === 0 && rows.length <= sel.limit && pagesOf(page.list) === 1,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
