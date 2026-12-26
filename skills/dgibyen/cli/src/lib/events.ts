// Pure helpers that turn a saunagus in DGI Byen's Halbooking list into the command's row.

export const VENUE = "DGI Byen";
export const ADDRESS = "Tietgensgade 65, 1704 København V";
export const HOLD_URL = "https://dgi-byen.halbooking.dk/newlook/proc_vishold.asp?hold=";
/** The list's own category of every saunagus (the regular classes and the events), as the site's menu links it. */
export const SAUNAGUS = "508";
/** The query keys the list's next-page link carries. */
export const MORE_KEYS = ["liste", "dato", "forrigetype", "seson", "scroll"] as const;
/**
 * The drop-in price of a regular class by its length, from dgibyen.dk/da/vandkulturhuset/saunagus, entry to
 * Vandkulturhuset included. The list shows a class's price only while it has free places.
 */
const BY_LENGTH: Record<string, number> = { "40": 150, "60": 200, "80": 250 };

type Text = string | null | undefined;
/** One hold as the list's narrow view picks it: its id (`item110033`) and the lines of its info box. */
export type Hold = { id: Text; lines: string[] | null };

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
  url: string;
  ticketUrl: string | null;
  description: string | null;
};

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

const MONTHS: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", maj: "05", jun: "06", jul: "07", aug: "08", sep: "09", okt: "10", nov: "11", dec: "12" };
const DATE = /^(?:\p{L}+\.?\s+)?(\d{1,2})\.\s*(\p{L}{3})\p{L}*\.?\s+(\d{4})$/u;
/** `Man 28. dec 2026` as 2026-12-28; null for anything else. */
export function dateOf(text: Text): string | null {
  const m = DATE.exec(text?.trim() ?? "");
  const month = m ? MONTHS[m[2]!.toLowerCase()] : undefined;
  const iso = m && month ? `${m[3]}-${month}-${m[1]!.padStart(2, "0")}` : "";
  return isRealDate(iso) ? iso : null;
}

const HOURS = /^(\d{1,2})[:.](\d{2})(?:\s*[-–]\s*(\d{1,2})[:.](\d{2}))?$/;
/** `14:45 - 15:45` as its start and its end; nulls for anything else. */
export function hoursOf(text: Text): { time: string | null; endTime: string | null } {
  const m = HOURS.exec(text?.trim() ?? "");
  const at = (h: string | undefined, min: string | undefined) => (h && min && Number(h) < 24 && Number(min) < 60 ? `${h.padStart(2, "0")}:${min}` : null);
  return { time: at(m?.[1], m?.[2]), endTime: at(m?.[3], m?.[4]) };
}

const PRICE = /^DKK\s*(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{2}))?$/i;
const STATUS = /ledige? plads|optaget|venteliste|startet|aflyst|lukket|tilmelding/i;
const PLACE = /vandkulturhuset|saunahuset/i;
/**
 * A hold only members may book. The list has none now: a saunagus is open to all, and members only pay 50 kr. less.
 * Should one come, it is left out, since hvaskerder shows nothing that needs a membership.
 */
export const MEMBERS_ONLY = /(?:kun|udelukkende) for medlemmer|medlemshold|medlemsgus|kræver (?:et )?medlemskab|members only/i;

/** The price: the one the list shows, else the drop-in price of a regular class by its length; free never (entry is paid). */
export function priceOf(title: string, shown: Text): Pick<Row, "priceDKK" | "free" | "priceText"> {
  const m = PRICE.exec(shown?.trim() ?? "");
  const amount = m ? Number(m[1]!.replace(/\./g, "")) : BY_LENGTH[/^saunagus (\d{2}) min\b/i.exec(title)?.[1] ?? ""];
  if (amount === undefined || !(amount > 0)) return { priceDKK: null, free: null, priceText: null };
  return { priceDKK: amount, free: false, priceText: `${amount} kr. inkl. adgang til Vandkulturhuset` };
}

/** One hold as a row; null for one with no readable id, title, date or time, which the command counts as unreadable. */
export function toRow(h: Hold): Row | null {
  const id = /^item(\d+)$/.exec(h.id?.trim() ?? "")?.[1];
  const [title, ...rest] = (h.lines ?? []).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  let date: string | null = null;
  let hours: ReturnType<typeof hoursOf> = { time: null, endTime: null };
  let shown: string | undefined;
  let place: string | undefined;
  let instructor: string | undefined;
  const status: string[] = [];
  for (const line of rest) {
    if (!date && dateOf(line)) date = dateOf(line);
    else if (!hours.time && hoursOf(line).time) hours = hoursOf(line);
    else if (PRICE.test(line)) shown ??= line;
    else if (STATUS.test(line)) status.push(line);
    else if (!place && PLACE.test(line)) place = line;
    else instructor ??= line;
  }
  if (!id || !title || !date || !hours.time) return null;
  const text = [title, ...status].join(" ");
  return {
    id,
    title,
    date,
    ...hours,
    venue: VENUE,
    address: ADDRESS,
    area: "kbh",
    ...priceOf(title, shown),
    soldOut: /optaget/i.test(text) ? true : null,
    cancelled: /aflyst/i.test(text),
    url: `${HOLD_URL}${id}`,
    ticketUrl: `${HOLD_URL}${id}`,
    description: [place, instructor && `Gusmester: ${instructor}`].filter(Boolean).join(". ") || null,
  };
}

/** Whether a hold is a saunagus, by its title or its place: the category holds nothing else, so a list without one is no longer the category's. */
export const isSaunagus = (h: Hold) => /gus|sauna/i.test(h.lines?.[0] ?? "") || (h.lines ?? []).some((l) => /saunahuset/i.test(l));

/** The next page's query, from the list's next-page link (`proc_liste.asp?liste=liste1&dato=18-01-2027&…`); null for a link of another shape. */
export function moreQuery(href: Text): Record<(typeof MORE_KEYS)[number], string> | null {
  const m = /^proc_liste\.asp\?(.+)$/.exec(href?.trim() ?? "");
  if (!m) return null;
  const params = new URLSearchParams(m[1]);
  if ([...params.keys()].some((k) => !(MORE_KEYS as readonly string[]).includes(k)) || MORE_KEYS.some((k) => !params.has(k))) return null;
  return Object.fromEntries(MORE_KEYS.map((k) => [k, params.get(k)!])) as Record<(typeof MORE_KEYS)[number], string>;
}

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number };

/** The period's rows from the pages read, and whether they are all of it (`stopped`: a next page was left unread). */
export function selectEvents(holds: readonly Hold[], sel: Selection & { stopped: boolean }) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const hold of holds) {
    // what is no saunagus is not this category's, and what needs a membership is not for hvaskerder
    if (!isSaunagus(hold) || (hold.lines ?? []).some((l) => MEMBERS_ONLY.test(l))) continue;
    const row = toRow(hold);
    if (!row) {
      // A hold dated outside the period says nothing about it.
      const day = (hold.lines ?? []).map(dateOf).find(Boolean);
      if (!day || (day >= sel.from && day <= sel.to)) unreadable++;
      continue;
    }
    // the next page starts again on the day the last one ended
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (row.date < sel.from || row.date > sel.to) continue;
    if (row.cancelled && !sel.includeCancelled) continue;
    if (!words.every((w) => fold(`${row.title} ${row.description ?? ""}`).includes(w))) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`) || a.id.localeCompare(b.id));
  return {
    source: "DGI Byen, Saunahuset i Vandkulturhuset (dgi-byen.halbooking.dk)",
    total: rows.length,
    // The list starts with what has not ended yet, so today's earlier holds are gone from it.
    complete: sel.from > sel.today && !sel.stopped && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
