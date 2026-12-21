// Pure helpers that turn an event in dialekt Beer Bar's events table into the command's row.

export const VENUE = "Dialekt Beer Bar";
export const ADDRESS = "Viktoriagade 1, 1655 København V";
export const EVENTS_URL = "https://dialektbar.dk/events/";

export type Entry = Record<"id" | "title" | "start", string | null> & { text: string[] | null };

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  endTime: string | null;
  venue: string;
  address: string | null;
  area: "cph";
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

// A status the bar puts before or after the title: "UDSOLGT: Musikbingo", "Mød bryggeren – AFLYST", "Musikbingo – udskudt til januar".
const WORD = String.raw`(udsolgt|sold[\s-]?out|aflyst|cancell?ed|udskudt|postponed)(?!\p{L})(?!\s+(?:fra|from)(?!\p{L}))`;
const LEADING = new RegExp(String.raw`^[(\[]?\s*${WORD}\s*(?:[)\]]\s*[-–—:!|]*|[-–—:!|]+)\s*`, "iu");
const TRAILING = new RegExp(String.raw`(?:\s*[-–—:|]\s*${WORD}(?:\s+(?:til|to)\s.*)?[\s!.]*|\s*[(\[]\s*${WORD}[^)\]]*[)\]][\s!.]*)$`, "iu");
// In capitals it needs no mark beside it: "AFLYST Musikbingo".
const CAPITALS = /^(UDSOLGT|AFLYST|UDSKUDT)\s+|\s+(UDSOLGT|AFLYST|UDSKUDT)[\s!.]*$/u;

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

const COPENHAGEN = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Copenhagen", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** `2026-12-22T19:30:00+01:00` as its day and clock time in Copenhagen; null without an offset or a real moment. */
export function startOf(text: string | null): { date: string; time: string } | null {
  const s = text?.trim() ?? "";
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})$/.test(s) || !isRealDate(s.slice(0, 10))) return null;
  const at = new Date(s);
  if (Number.isNaN(at.getTime())) return null;
  const [date, time] = COPENHAGEN.format(at).split(" ");
  return { date: date!, time: time! };
}

// "Det koster gratis at deltage!": free for everyone who comes. A line that names a condition is not.
const FREE = /\b(?:gratis at deltage|gratis adgang|gratis entr[ée]|fri entr[ée]|free (?:entry|entrance|admission|to (?:join|participate|play)))(?![\p{L}\p{N}])/iu;
const CONDITION = /medlem|member|med (?:entr[ée]|billet|køb)|for børn|under \d+|før kl/i;
// "Pris: 150 kr." or "Billet: 100,-" on a line of its own.
const PRICE = /^(?:pris|price|billet(?:ter)?|tickets?|entr[ée])(?![\p{L}\p{N}])[^0-9]*(\d{1,4})(?:,\d{2})?\s*(?:kr\.?|dkk|,-)/iu;

/** The price the text gives: a labelled amount, or a free entry with no condition; otherwise nothing. */
export function priceOf(lines: readonly string[]): Pick<Row, "priceDKK" | "free" | "priceText"> {
  for (const line of lines) {
    const m = PRICE.exec(line);
    if (m) {
      const priceDKK = Number(m[1]);
      return { priceDKK, free: priceDKK > 0 ? false : null, priceText: line };
    }
  }
  const line = lines.find((l) => FREE.test(l));
  if (!line) return { priceDKK: null, free: null, priceText: null };
  return CONDITION.test(line) ? { priceDKK: null, free: null, priceText: line } : { priceDKK: 0, free: true, priceText: line };
}

// hvaskerder lists only what is open to all, free or paid per time: an evening for members is left out.
const MEMBERS_ONLY = /\b(?:kun for medlemmer|kun medlemmer|kun åben for medlemmer|medlemsaften|members[\s-]only)\b/i;

/** One event as a row; null for one with no readable id, start or title, which the command counts as unreadable. */
export function toRow(e: Entry): Row | null {
  const eventId = /^event-row-(\d+)$/.exec(e.id?.trim() ?? "")?.[1];
  const start = startOf(e.start);
  const { title, ...status } = statusOf(e.title ?? "");
  if (!eventId || !start || !title) return null;
  const text = (e.text ?? []).map((l) => l.trim()).filter(Boolean);
  return {
    // an event of its own on Untappd per evening; the start keeps two of one id apart
    id: `${eventId}-${start.date}-${start.time.replace(":", "")}`,
    title,
    date: start.date,
    time: start.time,
    endTime: null,
    venue: VENUE,
    address: ADDRESS,
    area: "cph",
    ...priceOf(text),
    ...status,
    // the events page opens at the event's row
    url: `${EVENTS_URL}#event-row-${eventId}`,
    ticketUrl: null,
    description: text.join("\n") || null,
  };
}

export const membersOnly = (row: Row): boolean => MEMBERS_ONLY.test(`${row.title}\n${row.description ?? ""}`);

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number };

export function selectEvents(entries: readonly Entry[], sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const entry of entries) {
    const row = toRow(entry);
    if (!row) {
      // An entry dated outside the period says nothing about it.
      const date = startOf(entry.start)?.date;
      if (!date || (date >= sel.from && date <= sel.to)) unreadable++;
      continue;
    }
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (row.date < sel.from || row.date > sel.to) continue;
    if (membersOnly(row)) continue;
    if (row.cancelled && !sel.includeCancelled) continue;
    if (!words.every((w) => fold(`${row.title} ${row.description ?? ""}`).includes(w))) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return {
    source: "dialekt Beer Bar (dialektbar.dk)",
    total: rows.length,
    // The table is of upcoming events, and may drop today's once it has begun.
    complete: sel.from > sel.today && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
