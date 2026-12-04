// Pure helpers that turn VEGA's calendar entries into the command's rows. VEGA stores a concert's day in
// `date` and only the clock in `time` and `doorsOpenAt` (on another date), which its pages show in Danish time.

export const ADDRESS = "Enghavevej 40, 1674 København V";
const ORIGIN = "https://vega.dk";
/** A state that means the concert is not held on its date. */
const OFF = new Set(["aflyst", "flyttet"]);

type Named = { name: string } | null | undefined;
export type Entry = {
  id: string;
  title: string;
  slug: string;
  price?: number | null;
  genre?: Named;
  secondaryGenre?: Named;
  tertiaryGenre?: Named;
  venue?: Named;
  dates: { date: string; doorsOpenAt?: string | null; time?: string | null; purchaseAtHref?: string | null; state?: Named }[];
  meta?: { description?: string | null } | null;
};

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  doorsOpen: string | null;
  venue: string;
  address: string;
  area: "cph";
  priceDKK: number | null;
  genres: string[];
  status: string | null;
  soldOut: boolean;
  cancelled: boolean;
  url: string;
  ticketUrl: string | null;
  description: string | null;
};

const DAY = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Copenhagen", year: "numeric", month: "2-digit", day: "2-digit" });
const CLOCK = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Copenhagen", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const instant = (s: string | null | undefined): Date | null => {
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
};
/** The Copenhagen date of an instant, YYYY-MM-DD. */
export const dayOf = (s: string | null | undefined): string | null => {
  const d = instant(s);
  return d ? DAY.format(d) : null;
};
/** The Copenhagen clock of an instant, HH:MM, as VEGA's own pages show it. */
export const clockOf = (s: string | null | undefined): string | null => {
  const d = instant(s);
  return d ? CLOCK.format(d) : null;
};

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const text = (s: string | null | undefined): string | null => {
  const t = (s ?? "").replace(/\s+/g, " ").trim();
  return t || null;
};

/** One row per showing of an entry; a showing that cannot be read, or an entry with no title, is left out. */
export function toRows(e: Entry): Row[] {
  const title = text(e.title);
  if (!title) return [];
  const genres = [...new Set([e.genre, e.secondaryGenre, e.tertiaryGenre].map((g) => text(g?.name)).filter((g): g is string => g !== null))];
  const rows: Row[] = [];
  for (const d of e.dates) {
    const date = dayOf(d.date);
    if (!date) continue;
    const status = text(d.state?.name);
    const time = clockOf(d.time);
    rows.push({
      // two showings on one day are two rows
      id: `${e.id}-${date}${time ? `-${time.replace(":", "")}` : ""}`,
      title,
      date,
      time,
      doorsOpen: clockOf(d.doorsOpenAt),
      venue: text(e.venue?.name) ?? "VEGA",
      address: ADDRESS,
      area: "cph",
      priceDKK: typeof e.price === "number" ? e.price : null,
      genres,
      status,
      soldOut: status?.toLowerCase() === "udsolgt",
      cancelled: status !== null && OFF.has(status.toLowerCase()),
      url: `${ORIGIN}/event/${e.slug}`,
      ticketUrl: text(d.purchaseAtHref),
      description: text(e.meta?.description),
    });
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

const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

export function selectEvents(entries: readonly Entry[], sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const e of entries) {
    const own = toRows(e);
    unreadable += e.dates.length - own.length;
    for (const row of own) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      if (row.date < sel.from || row.date > sel.to) continue;
      if (row.cancelled && !sel.includeCancelled) continue;
      if (words.length > 0) {
        const hay = fold([row.title, ...row.genres].join(" "));
        if (!words.every((w) => hay.includes(w))) continue;
      }
      rows.push(row);
    }
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return {
    source: "VEGA (vega.dk)",
    total: rows.length,
    // The calendar lists a concert only until it has started, so a period that takes in today may miss some.
    complete: sel.from > sel.today && !sel.truncated && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
