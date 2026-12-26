// Pure helpers that turn a block of the brewery's events page into the command's row.

export const EVENTS_URL = "https://sundbryg.dk/events/";

type Text = string | null;
export type Entry = { id: Text; start: Text; title: Text; price: Text; text: string[] | null; ticket: Text };

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  endTime: null;
  venue: "Svendborgsund Bryghus";
  address: "Nyborgvej 4D, 5700 Svendborg";
  area: "svendborg";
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

// A status put before or after the title: "AFLYST: Musikbingo", "Comedyaften (UDSOLGT)".
const WORD = String.raw`(udsolgt|aflyst|udskudt)(?!\p{L})`;
const LEADING = new RegExp(String.raw`^[(\[]?\s*${WORD}\s*(?:[)\]]\s*[-–—:!|]*|[-–—:!|]+)\s*`, "iu");
const TRAILING = new RegExp(String.raw`(?:\s*[-–—:|]\s*|\s*[(\[]\s*)${WORD}\s*[)\]!.]*\s*$`, "iu");
// In capitals it needs no mark beside it: "Comedyaften UDSOLGT", but not "NÆSTEN UDSOLGT".
const CAPITALS = /^(UDSOLGT|AFLYST|UDSKUDT)\s+|(?<!(?<!\p{L})(?:[Nn]æsten|NÆSTEN|[Ii]kke|IKKE|[Ss]nart|SNART))\s+(UDSOLGT|AFLYST|UDSKUDT)[\s!.]*$/u;

/** The title without its status words, and the status they gave. */
export function statusOf(raw: string): { title: string; soldOut: true | null; cancelled: boolean } {
  let title = raw.trim();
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

/** "29/01/2027 - 17:00" as its day and start; null without a real day. "0:00" is what the page shows when no time is given. */
export function startOf(start: Text): { date: string; time: string | null } | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})(?: - (\d{1,2}):(\d{2}))?$/.exec(start ?? "");
  const date = m && `${m[3]}-${m[2]}-${m[1]}`;
  if (!date || !isRealDate(date)) return null;
  const time = m[4] ? `${m[4].padStart(2, "0")}:${m[5]}` : null;
  return { date, time: time === "00:00" ? null : time };
}

/** The price on the event's picture: "Fri entré", "40kr.", "185", "Fra 399kr" (the cheapest ticket). Other words are kept as they are. */
export function priceOf(price: Text): Pick<Row, "priceDKK" | "free" | "priceText"> {
  if (!price) return { priceDKK: null, free: null, priceText: null };
  if (/^(?:fri entr[ée]|gratis(?: entr[ée])?)$/i.test(price)) return { priceDKK: 0, free: true, priceText: price };
  const m = /^(fra )?(\d+)(?:,-|,00)?(?: ?kr\.?)?$/i.exec(price);
  return m ? { priceDKK: Number(m[2]), free: false, priceText: `${m[1] ? "Fra " : ""}${m[2]} kr.` } : { priceDKK: null, free: null, priceText: price };
}

/** One event as a row; null for one with no readable id, date or title, which the command counts as unreadable. */
export function toRow(e: Entry): Row | null {
  const start = startOf(e.start);
  const { title, ...status } = statusOf(e.title ?? "");
  if (!e.id || !start || !title) return null;
  return {
    id: e.id,
    title,
    ...start,
    endTime: null,
    // The page is of what happens at the brewery, and names no other place.
    venue: "Svendborgsund Bryghus",
    address: "Nyborgvej 4D, 5700 Svendborg",
    area: "svendborg",
    ...priceOf(e.price),
    ...status,
    url: `${EVENTS_URL}#${e.id}`,
    ticketUrl: e.ticket?.startsWith("https://") ? e.ticket : null,
    description: e.text?.join("\n") || null,
  };
}

// The brewery closed for a private party.
const CLOSED = /(?<!\p{L})(?:lukket|private? (?:arrangement|selskab|fest))(?!\p{L})/iu;

export type Selection = { today: string; from: string; to: string; includeCancelled: boolean; limit: number };

export function selectEvents(events: readonly Entry[], sel: Selection) {
  const rows: Row[] = [];
  let unreadable = 0;
  for (const e of events) {
    const row = toRow(e);
    if (!row) {
      // An event dated outside the period says nothing about it.
      const date = startOf(e.start)?.date;
      if (!date || (date >= sel.from && date <= sel.to)) unreadable++;
      continue;
    }
    if (row.date < sel.from || row.date > sel.to) continue;
    if (row.cancelled && !sel.includeCancelled) continue;
    if (CLOSED.test(row.title)) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return {
    source: "Svendborgsund Bryghus (sundbryg.dk)",
    total: rows.length,
    // The page is of upcoming events, and may drop today's once it has begun. With no event at all, an empty page and
    // one that could not be filled look the same.
    complete: sel.from > sel.today && unreadable === 0 && rows.length <= sel.limit && events.length > 0,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
