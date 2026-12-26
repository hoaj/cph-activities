// Pure helpers that turn a day in Dorthea's Bar's pretix calendar, and an event's own ticket list, into the command's row.

export const VENUE = "Dorthea's Bar";
export const ADDRESS = "Utterslev Torv 6, 2400 København NV";
const AT_THE_BAR = /utterslev\s*torv/i;

type Text = string | null | undefined;
/** One event on one day of the organiser's calendar widget. */
export type Entry = {
  name: string;
  time?: Text;
  continued?: boolean | null;
  location?: Text;
  availability?: { reason?: Text } | null;
  event_url: string;
  subevent?: number | string | null;
};
export type Day = { date: string; events: readonly Entry[] };
/** What an event's own widget says: its text and the tickets it sells. */
export type Tickets = {
  frontpage_text?: Text;
  items_by_category: readonly {
    items: readonly { name: string; price?: { gross: string } | null; variations?: readonly { value: string; price?: { gross: string } | null }[] | null }[];
  }[];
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
/** Text without its HTML tags, with its entities (&amp;, &#8211;) turned back into characters, on one line; null when empty. */
export function plain(s: Text): string | null {
  const text = (s ?? "").replace(/<[^>]*>/g, " ").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== "#") return NAMED[e.toLowerCase()] ?? m;
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
  });
  return text.replace(/\s+/g, " ").trim() || null;
}

// A status the bar puts before or after the title: "AFLYST: Popquiz", "Musikquiz – UDSOLGT".
const WORD = String.raw`(udsolgt|aflyst|udskudt)(?!\p{L})`;
const LEADING = new RegExp(String.raw`^[(\[]?\s*${WORD}\s*(?:[)\]]\s*[-–—:!|]*|[-–—:!|]+)\s*`, "iu");
const TRAILING = new RegExp(String.raw`(?:\s*[-–—:|]\s*${WORD}[\s!.]*|\s*[(\[]\s*${WORD}[^)\]]*[)\]][\s!.]*)$`, "iu");
// In capitals it needs no mark beside it: "AFLYST Popquiz".
const CAPITALS = /^(UDSOLGT|AFLYST|UDSKUDT)\s+|\s+(UDSOLGT|AFLYST|UDSKUDT)[\s!.]*$/u;

/** The title without its status words, and the status they gave. */
export function statusOf(raw: string): { title: string; soldOut: true | null; cancelled: boolean } {
  let title = raw;
  let soldOut: true | null = null;
  let cancelled = false;
  for (;;) {
    const m = LEADING.exec(title) ?? TRAILING.exec(title) ?? CAPITALS.exec(title);
    if (!m) break;
    if (/^udsolgt/i.test((m[1] ?? m[2])!)) soldOut = true;
    else cancelled = true;
    title = (title.slice(0, m.index) + title.slice(m.index + m[0].length)).trim();
  }
  return { title, soldOut, cancelled };
}

/** `19:30 – 21:30`, or a start alone, as its start and its end. */
export function hoursOf(text: Text): { time: string | null; endTime: string | null } {
  const m = /^(\d{1,2})[.:](\d{2})(?:\s*[-–]\s*(\d{1,2})[.:](\d{2}))?$/.exec(text?.trim() ?? "");
  const at = (h: string | undefined, min: string | undefined) => (h && min && Number(h) < 24 && Number(min) < 60 ? `${h.padStart(2, "0")}:${min}` : null);
  return { time: at(m?.[1], m?.[2]), endTime: at(m?.[3], m?.[4]) };
}

/** Whether a postcode is in Københavns or Frederiksberg Kommune (2300 Amager too; 2770 Kastrup and 2791 Dragør are not). */
export const inKommunerne = (zip: number) => (zip >= 1000 && zip <= 2450) || zip === 2500 || zip === 2700 || zip === 2720;

/** The place an event's location names: the bar for Utterslev Torv (written several ways) or none; another place as written; null for one outside the kommuner. */
export function placeOf(location: Text): { venue: string; address: string | null } | null {
  const lines = (location ?? "").split(/\r?\n/).map((l) => plain(l)).filter((l): l is string => !!l);
  if (!lines.length || AT_THE_BAR.test(lines.join(" "))) return { venue: VENUE, address: ADDRESS };
  const zip = /(?<!\d)(\d{4})(?!\d)/.exec(lines.slice(1).join(" ") || lines[0]!)?.[1];
  if (zip && !inKommunerne(Number(zip))) return null;
  // one line with a postcode is an address too: "Nørrebrogade 1, 2200 København N"
  return { venue: lines[0]!, address: lines.length > 1 || zip ? lines.join(", ") : null };
}

// Words that make an event one for members only, which hvaskerder never shows; a ticket with a member price is fine.
const MEMBERS_ONLY = /\bkun for medlemmer\b|\bmedlemsaften\b|\bmedlemsarrangement\b/i;
// "Ikke-medlem" (non-member) is the ticket for everyone else.
const MEMBER_TICKET = /(?<!ikke[\s-]*)medlem/i;

const amount = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(".", ","));
const kr = (n: number) => `${amount(n)} kr.`;
/**
 * The price of an event's tickets, those for members left out: one price as its amount, several as their range in
 * the text. Free only when every ticket costs 0 (a free sign-up anyone can take). Null when it sells only tickets
 * for members, which makes it an event for members.
 */
export function priceOf(t: Tickets): Pick<Row, "priceDKK" | "free" | "priceText"> | null {
  const items = t.items_by_category.flatMap((c) => c.items);
  const open = items.filter((i) => !MEMBER_TICKET.test(i.name));
  if (items.length && !open.length) return null;
  const prices = open
    .flatMap((i) => (i.variations?.length ? i.variations.map((v) => v.price?.gross) : [i.price?.gross]))
    .map((g) => Number(g))
    .filter((n) => Number.isFinite(n) && n >= 0);
  if (!prices.length) return { priceDKK: null, free: null, priceText: null };
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  if (min === max) return { priceDKK: min, free: min === 0, priceText: min === 0 ? "Gratis" : kr(min) };
  return { priceDKK: null, free: min === 0 ? null : false, priceText: `${amount(min)}–${kr(max)}` };
}

/** The event's page on pretix as its own path part, `julebanko26`; null for a link elsewhere. */
export function slugOf(url: string): string | null {
  const m = /^https:\/\/billetter\.dortheasbar\.dk\/([^/?#]+)\//.exec(url);
  return m ? decodeURIComponent(m[1]!) : null;
}

/** One event on one day as a row without its price; null for one with no title or no page, which the command counts as unreadable. */
export function toRow(date: string, e: Entry): (Omit<Row, "priceDKK" | "free" | "priceText"> & { slug: string; subevent: string | null }) | null {
  const { title, soldOut, cancelled } = statusOf(plain(e.name) ?? "");
  const slug = slugOf(e.event_url);
  if (!isRealDate(date) || !title || !slug) return null;
  const { time, endTime } = hoursOf(e.time);
  const place = placeOf(e.location) ?? { venue: "", address: null };
  const reason = e.availability?.reason ?? "";
  return {
    // the page's path names the event; an event in a series has one page per date
    id: [slug, e.subevent ?? "", date, time?.replace(":", "") ?? ""].filter(Boolean).join("-"),
    slug,
    subevent: e.subevent == null ? null : String(e.subevent),
    title,
    date,
    time,
    endTime,
    ...place,
    area: "kbh",
    // pretix's own words: "soldout", or "waitinglist" when it is sold out and people may sign up for a cancellation
    soldOut: soldOut ?? (/^(soldout|waitinglist)$/.test(reason) ? true : null),
    cancelled,
    url: e.event_url,
    ticketUrl: e.event_url,
    description: null,
  };
}

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number };
export type Picked = NonNullable<ReturnType<typeof toRow>>;

/** The period's events from its months' calendars, soonest first: those outside the kommuner and those for members left out. */
export function selectEvents(months: readonly (readonly (readonly (Day | null)[])[])[], sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Picked[] = [];
  let unreadable = 0;
  for (const day of months.flat(2)) {
    if (!day || day.date < sel.from || day.date > sel.to) continue;
    for (const e of day.events) {
      // a day an event that began earlier still runs: its row is the day it begins
      if (e.continued) continue;
      const row = toRow(day.date, e);
      if (!row) {
        unreadable++;
        continue;
      }
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      if (!placeOf(e.location) || MEMBERS_ONLY.test(row.title)) continue;
      if (row.cancelled && !sel.includeCancelled) continue;
      if (!words.every((w) => fold(row.title).includes(w))) continue;
      rows.push(row);
    }
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return { rows, unreadable };
}

/** The row with what the event's own widget says: its text and its price; null when that makes it an event for members only. */
export function withTickets(row: Picked, t: Tickets): Row | null {
  const price = priceOf(t);
  const description = plain(t.frontpage_text);
  if (!price || MEMBERS_ONLY.test(description ?? "")) return null;
  const { id, title, date, time, endTime, venue, address, area, soldOut, cancelled, url, ticketUrl } = row;
  return { id, title, date, time, endTime, venue, address, area, ...price, soldOut, cancelled, url, ticketUrl, description };
}

/** Each month (YYYY-MM) a period touches. */
export function monthsOf(from: string, to: string): string[] {
  const months: string[] = [];
  for (let [y, m] = [Number(from.slice(0, 4)), Number(from.slice(5, 7))]; `${y}-${String(m).padStart(2, "0")}` <= to.slice(0, 7); m === 12 ? ((y += 1), (m = 1)) : (m += 1)) {
    months.push(`${y}-${String(m).padStart(2, "0")}`);
  }
  return months;
}
