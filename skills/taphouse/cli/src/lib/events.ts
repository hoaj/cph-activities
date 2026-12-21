// Pure helpers that turn an event card on taphouse.dk/events into the command's row.

export const VENUE = "Taphouse";
export const ADDRESS = "Lavendelstræde 15, 1462 København K";
export const EVENTS_URL = "https://taphouse.dk/events";

/** One card as the page gives it: the card's id, its heading, `Kl. 20.00`, its text, `mandag` and `dec`, `21.`, its buttons' links. */
export type Entry = Record<"id" | "title" | "time" | "text" | "day", string | null> & { dayParts: string[]; links: string[] };

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  endTime: string | null;
  venue: string;
  address: string;
  area: "cph";
  priceDKK: number | null;
  free: boolean | null;
  priceText: string | null;
  soldOut: true | null;
  cancelled: boolean;
  url: string;
  ticketUrl: string | null;
  facebookUrl: string | null;
  description: string | null;
};

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

const WEEKDAYS = ["søndag", "mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag"];
const MONTHS = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];

/**
 * The card's day as YYYY-MM-DD. The page gives the weekday, the day and the month but no year: the year is the one,
 * of the year before today's to three after, in which that day is that weekday (only one of five years can be).
 */
export function dateOf(weekday: string | undefined, day: string | null, month: string | undefined, today: string): string | null {
  const w = WEEKDAYS.indexOf(weekday?.trim().toLowerCase() ?? "");
  const d = /^(\d{1,2})\s*\.?$/.exec(day?.trim() ?? "")?.[1];
  const name = month?.trim().toLowerCase().replace(/\.$/, "") ?? "";
  const m = MONTHS.findIndex((p) => name.startsWith(p));
  if (w < 0 || !d || m < 0) return null;
  const year = Number(today.slice(0, 4));
  for (let y = year - 1; y <= year + 3; y++) {
    const date = `${y}-${String(m + 1).padStart(2, "0")}-${d.padStart(2, "0")}`;
    if (isRealDate(date) && new Date(`${date}T12:00:00Z`).getUTCDay() === w) return date;
  }
  return null;
}

const clock = (h: string, mm: string) => (Number(h) < 24 && Number(mm) < 60 ? `${h.padStart(2, "0")}:${mm}` : null);

/** `Kl. 20.00` or `Kl. 20.00 - 23.00` as its start and end; nulls for anything else. */
export function timesOf(text: string | null): { time: string | null; endTime: string | null } {
  const m = /^kl\.?\s*(\d{1,2})[.:](\d{2})(?:\s*[-–]\s*(\d{1,2})[.:](\d{2}))?$/i.exec(text?.trim() ?? "");
  if (!m) return { time: null, endTime: null };
  return { time: clock(m[1]!, m[2]!), endTime: m[3] ? clock(m[3], m[4]!) : null };
}

// A status the title puts before or after itself: "AFLYST: Quiz", "Quiz - UDSOLGT", "Quiz (aflyst)".
const WORD = String.raw`(udsolgt|sold[\s-]?out|aflyst|cancell?ed|udskudt|postponed)(?!\p{L})`;
const LEADING = new RegExp(String.raw`^[(\[]?\s*${WORD}\s*(?:[)\]]\s*[-–—:!|]*|[-–—:!|]+)\s*`, "iu");
const TRAILING = new RegExp(String.raw`(?:\s*[-–—:|]\s*|\s*[(\[]\s*)${WORD}\s*[)\]!.]*\s*$`, "iu");
// The emoji the titles end on ("Quiz på Taphouse - December 🍺"), and the spaces around them.
const EMOJI_END = /[\s\p{Extended_Pictographic}\p{Emoji_Modifier}\u{FE0F}\u{200D}]+$/u;

/** The title without its status words and closing emoji, and the status they gave. */
export function statusOf(raw: string): { title: string; soldOut: true | null; cancelled: boolean } {
  let title = raw.replace(/\s+/g, " ").replace(EMOJI_END, "").trim();
  let soldOut: true | null = null;
  let cancelled = false;
  for (;;) {
    const m = LEADING.exec(title) ?? TRAILING.exec(title);
    if (!m) break;
    if (/^(?:udsolgt|sold)/i.test(m[1]!)) soldOut = true;
    else cancelled = true;
    title = (title.slice(0, m.index) + title.slice(m.index + m[0].length)).replace(EMOJI_END, "").trim();
  }
  return { title, soldOut, cancelled };
}

// "60 kr. pr. deltager", "Pris: 150 kr.", "Billet 200,-": a price per person; a gift card of 250 kr. to the winners is none.
// A whole number only: not the tail of "1.200", "49,50" or "100-150", which would be a wrong price ("kl. 20.00 - 60 kr." in a list is 60).
const PER_HEAD = /(?<![\d.,]|\d[-–])(\d+)\s*(?:kr\.?|,-|dkk)\s*(?:pr\.?|per)\s*(?:deltager|person|pers\.?|billet|mand)\b/i;
const PRICE_LABEL = /\b(?:pris|billetpris|entré|entre)\s*:?\s*(\d+)(?![.,]\d|\s*[-–]\s*\d)\s*(?:kr\.?|,-|dkk)/i;
// Open to all for free; a price on a condition ("gratis for medlemmer", "gratis med billet") is none of these.
const FREE = /(?<!\p{L})(?:gratis|fri)\s+(?:entré|entre|adgang|indgang)(?!\p{L})(?!\s+(?:for|til)\s+(?:vores\s+)?medlem)|\bfree\s+(?:entry|entrance|admission)\b/iu;

/** The price the text gives per person, or free entry; nulls when it gives neither. */
export function priceOf(text: string): { priceDKK: number | null; free: boolean | null; priceText: string | null } {
  const m = PER_HEAD.exec(text) ?? PRICE_LABEL.exec(text);
  if (m) return { priceDKK: Number(m[1]), free: Number(m[1]) === 0, priceText: m[0].trim() };
  const f = FREE.exec(text);
  return f ? { priceDKK: 0, free: true, priceText: f[0] } : { priceDKK: null, free: null, priceText: null };
}

// hvaskerder takes only what is free or paid per time: an event for members alone is no row.
const MEMBERS = /\b(?:kun for (?:vores )?medlemmer|kun (?:åben )?for medlemmer|kun medlemmer|medlemsarrangement|medlemsaften|members[- ]only|only for members|for members only)\b/i;
export const membersOnly = (text: string) => MEMBERS.test(text);

/** One card as a row; null for one with no readable id, day or title, which the command counts as unreadable. */
export function toRow(e: Entry, today: string): Row | null {
  const cardId = /^event-([A-Za-z0-9_-]+)$/.exec(e.id?.trim() ?? "")?.[1];
  const date = dateOf(e.dayParts[0], e.day, e.dayParts[e.dayParts.length - 1], today);
  const { title, ...status } = statusOf(e.title ?? "");
  if (!cardId || !date || !title) return null;
  const { time, endTime } = timesOf(e.time);
  const text = e.text?.trim() || null;
  const facebookUrl = e.links.find((l) => /^https:\/\/(?:www\.)?facebook\.com\/events\//.test(l)) ?? null;
  const ticketUrl = e.links.find((l) => /^https?:\/\//.test(l) && !/facebook\.com\//.test(l)) ?? null;
  const fbId = /\/events\/(\d+)/.exec(facebookUrl ?? "")?.[1];
  return {
    // the Facebook event outlives the card that shows it; the day and the start tell two showings of one event apart
    id: `${fbId ?? cardId}-${date}-${time?.replace(":", "") ?? "0000"}`,
    title,
    date,
    time,
    endTime,
    venue: VENUE,
    address: ADDRESS,
    area: "cph",
    ...priceOf(`${e.title ?? ""}\n${text ?? ""}`),
    ...status,
    // the events have no page of their own on the site: this opens the list at the card
    url: `${EVENTS_URL}#event-${cardId}`,
    ticketUrl,
    facebookUrl,
    description: text,
  };
}

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number };

export function selectEvents(entries: readonly Entry[], sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const entry of entries) {
    const row = toRow(entry, sel.today);
    if (!row) {
      // A card dated outside the period says nothing about it.
      const date = dateOf(entry.dayParts[0], entry.day, entry.dayParts[entry.dayParts.length - 1], sel.today);
      if (!date || (date >= sel.from && date <= sel.to)) unreadable++;
      continue;
    }
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (row.date < sel.from || row.date > sel.to) continue;
    if (membersOnly(`${row.title}\n${row.description ?? ""}`)) continue;
    if (row.cancelled && !sel.includeCancelled) continue;
    if (!words.every((w) => fold(`${row.title} ${row.description ?? ""}`).includes(w))) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return {
    source: "Taphouse (taphouse.dk)",
    total: rows.length,
    // The list is of upcoming events: today's leaves it for the past events once the day is under way.
    complete: sel.from > sel.today && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
